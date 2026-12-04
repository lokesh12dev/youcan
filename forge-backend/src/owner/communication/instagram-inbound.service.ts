import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  BusinessMessageKind,
  ConsentScopeType,
  MessagingChannelType,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  InstagramNormalizedEvent,
  MetaInstagramProviderAdapter,
} from '../messaging/meta-instagram-provider.adapter';
import { classifyTextAgainstRules } from '../crm/crm-classifier.util';
import { CommunicationConsentService } from './communication-consent.service';
import { CommunicationGateway, CommsRealtimeEnvelope } from './communication.gateway';

function redactCdnUrl(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return null;
  }
}

@Injectable()
export class InstagramInboundService {
  private readonly logger = new Logger(InstagramInboundService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly metaAdapter: MetaInstagramProviderAdapter,
    private readonly consentService: CommunicationConsentService,
    private readonly gateway: CommunicationGateway,
  ) {}

  async processWebhookPayload(params: {
    payload: Record<string, unknown>;
    channelAccountIdHint?: string;
    organizationIdHint?: string;
    isSimulated?: boolean;
  }) {
    const events = this.metaAdapter.normalizeWebhookPayload(params.payload);
    const results: Array<{
      eventId: string;
      eventKind: string;
      status: string;
      conversationId?: string;
      messageId?: string;
      leadId?: string;
    }> = [];

    for (const ev of events) {
      const res = await this.processSingleEvent(ev, params);
      results.push(res);
    }

    return {
      receivedCount: events.length,
      results,
    };
  }

  private async resolveChannelAccount(
    ev: InstagramNormalizedEvent,
    params: { channelAccountIdHint?: string; organizationIdHint?: string; isSimulated?: boolean },
    db: Prisma.TransactionClient = this.prisma,
  ) {
    if (!ev.instagramAccountId) return null;
    return db.channelAccount.findFirst({
      where: {
        id: params.channelAccountIdHint,
        organizationId: params.organizationIdHint,
        channelType: MessagingChannelType.INSTAGRAM_META,
        isActive: true,
        isSimulated: params.isSimulated,
        connectionState: { in: ['CONNECTED', 'SIMULATED'] },
        providerAuthorization: {
          provider: 'META_INSTAGRAM',
          instagramAccountId: ev.instagramAccountId,
          revokedAt: null,
        },
      },
      include: { branchAssignments: true },
    });
  }

  private async processSingleEvent(
    ev: InstagramNormalizedEvent,
    params: {
      channelAccountIdHint?: string;
      organizationIdHint?: string;
      isSimulated?: boolean;
    },
  ): Promise<{
    eventId: string;
    eventKind: string;
    status: string;
    conversationId?: string;
    messageId?: string;
    leadId?: string;
  }> {
    const channelAccount = await this.resolveChannelAccount(ev, params);
    if (!channelAccount) {
      this.logger.warn(
        `IG webhook event ${ev.providerEventId} dropped: no matching ChannelAccount (igId=${ev.instagramAccountId ?? 'none'})`,
      );
      return {
        eventId: ev.providerEventId,
        eventKind: ev.eventKind,
        status: 'NO_CHANNEL_ACCOUNT',
      };
    }

    const organizationId = channelAccount.organizationId;
    const notifications: Array<Pick<CommsRealtimeEnvelope, 'eventType' | 'payload'>> = [];
    const outcome = await this.prisma.$transaction(async (tx) => {
      // Serialize competing deliveries for one account before reading its thread state.
      await tx.$queryRaw`SELECT id FROM "ChannelAccount" WHERE id = ${channelAccount.id} FOR UPDATE`;
      const account = await this.resolveChannelAccount(ev, params, tx);
      if (!account) return { eventId: ev.providerEventId, eventKind: ev.eventKind, status: 'NO_CHANNEL_ACCOUNT' };

      const key = {
        organizationId,
        channelAccountId: account.id,
        provider: 'META_INSTAGRAM',
        providerEventId: ev.providerEventId,
      };
      const receipt = await tx.crmInboundEvent.createMany({
        data: [{
          ...key,
          channel: 'INSTAGRAM_META',
          channelAccountRefId: account.id,
          senderRawId: ev.senderScopedId ?? '',
          bodyText: '',
          messageType: ev.eventKind,
          eventTimestamp: ev.timestamp ?? new Date(),
          isSimulated: account.isSimulated,
          attemptsCount: 1,
        }],
        skipDuplicates: true,
      });
      const duplicate = { eventId: ev.providerEventId, eventKind: ev.eventKind, status: 'DUPLICATE_SKIPPED' };
      if (receipt.count === 0) return duplicate;

      const legacyMessage = await tx.businessMessage.findFirst({
        where: {
          organizationId,
          externalEventId: ev.providerEventId,
          conversation: { channelAccountId: account.id },
        },
        select: { id: true },
      });
      const result = legacyMessage
        ? duplicate
        : await this.applyEvent(tx, ev, account, (eventType, payload) => {
            notifications.push({ eventType, payload });
          });
      await tx.crmInboundEvent.update({
        where: { organizationId_channelAccountId_provider_providerEventId: key },
        data: { processingStatus: result.status },
      });
      return result;
    });
    for (const notification of notifications) {
      this.gateway.publishEvent(organizationId, notification.eventType, notification.payload);
    }
    return outcome;
  }

  private async applyEvent(
    tx: Prisma.TransactionClient,
    ev: InstagramNormalizedEvent,
    channelAccount: NonNullable<Awaited<ReturnType<InstagramInboundService['resolveChannelAccount']>>>,
    publish: (eventType: CommsRealtimeEnvelope['eventType'], payload: Record<string, unknown>) => void,
  ) {
    const { organizationId, isSimulated } = channelAccount;
    if (ev.eventKind === 'UNKNOWN' || !ev.senderScopedId) {
      return { eventId: ev.providerEventId, eventKind: ev.eventKind, status: 'IGNORED_UNSUPPORTED' };
    }
    const eventDate = ev.timestamp ?? new Date();

    if (ev.eventKind === 'MESSAGE_READ') {
      const senderId = ev.senderScopedId;
      if (senderId) {
        const conv = await tx.businessConversation.findUnique({
          where: {
            organizationId_channelAccountId_externalThreadId: {
              organizationId,
              channelAccountId: channelAccount.id,
              externalThreadId: senderId,
            },
          },
        });
        if (conv) {
          await tx.businessMessage.updateMany({
            where: {
              organizationId,
              conversationId: conv.id,
              direction: 'OUTBOUND',
              isInternalNote: false,
              occurredAt: { lte: eventDate },
              state: { in: ['PROVIDER_ACCEPTED', 'SENT', 'DELIVERED'] },
            },
            data: { state: 'READ', stateUpdatedAt: new Date() },
          });
        }
      }
      return {
        eventId: ev.providerEventId,
        eventKind: ev.eventKind,
        status: 'PROCESSED_READ',
      };
    }

    if (ev.eventKind === 'MESSAGE_REACTION' && ev.reactionTargetMid) {
      const targetMsg = await tx.businessMessage.findFirst({
        where: {
          organizationId,
          providerMessageId: ev.reactionTargetMid,
          conversation: { channelAccountId: channelAccount.id },
        },
      });
      if (targetMsg) {
        let currentReactions: Array<{ emoji?: string; action?: string; senderId?: string }> = [];
        try {
          if (targetMsg.reactionSummaryJson) {
            currentReactions = JSON.parse(targetMsg.reactionSummaryJson);
          }
        } catch {
          currentReactions = [];
        }
        if (ev.reactionAction === 'unreact') {
          currentReactions = currentReactions.filter(
            (r) => r.senderId !== ev.senderScopedId,
          );
        } else {
          currentReactions = [
            ...currentReactions.filter((r) => r.senderId !== ev.senderScopedId),
            {
              emoji: ev.reactionEmoji || '❤️',
              action: ev.reactionAction || 'react',
              senderId: ev.senderScopedId ?? undefined,
            },
          ];
        }
        await tx.businessMessage.update({
          where: { id: targetMsg.id },
          data: { reactionSummaryJson: JSON.stringify(currentReactions) },
        });
        publish('inbox:message', {
          conversationId: targetMsg.conversationId,
          messageId: targetMsg.id,
          reactionUpdated: true,
        });
      }
      return {
        eventId: ev.providerEventId,
        eventKind: ev.eventKind,
        status: 'PROCESSED_REACTION',
      };
    }

    if (ev.eventKind === 'MESSAGE_EDIT' && ev.providerMessageId) {
      const targetMsg = await tx.businessMessage.findFirst({
        where: {
          organizationId,
          providerMessageId: ev.providerMessageId,
          conversation: { channelAccountId: channelAccount.id },
        },
      });
      if (targetMsg) {
        await tx.businessMessage.update({
          where: { id: targetMsg.id },
          data: {
            bodyText: ev.bodyText || targetMsg.bodyText,
            isEdited: true,
            editedAt: eventDate,
          },
        });
        publish('inbox:message', {
          conversationId: targetMsg.conversationId,
          messageId: targetMsg.id,
          edited: true,
        });
      }
      return {
        eventId: ev.providerEventId,
        eventKind: ev.eventKind,
        status: 'PROCESSED_EDIT',
      };
    }

    if (ev.eventKind === 'MESSAGE_ECHO') {
      if (ev.providerMessageId) {
        const existingMsg = await tx.businessMessage.findFirst({
          where: { organizationId, providerMessageId: ev.providerMessageId, conversation: { channelAccountId: channelAccount.id } },
        });
        if (existingMsg) {
          return {
            eventId: ev.providerEventId,
            eventKind: ev.eventKind,
            status: 'ECHO_ALREADY_RECORDED',
            conversationId: existingMsg.conversationId,
            messageId: existingMsg.id,
          };
        }
      }
      const threadId = ev.recipientScopedId || ev.senderScopedId || 'unknown';
      const conv = await tx.businessConversation.findUnique({
        where: {
          organizationId_channelAccountId_externalThreadId: {
            organizationId,
            channelAccountId: channelAccount.id,
            externalThreadId: threadId,
          },
        },
      });
      if (conv) {
        const echoMsg = await tx.businessMessage.create({
          data: {
            organizationId,
            conversationId: conv.id,
            direction: 'OUTBOUND',
            messageKind: 'TEXT',
            senderActorType: 'STAFF',
            senderDisplay: 'Instagram App Echo',
            bodyText: ev.bodyText || '[Instagram Media]',
            providerMessageId: ev.providerMessageId ?? null,
            externalEventId: ev.providerEventId,
            state: 'SENT',
            isSimulated,
            occurredAt: eventDate,
          },
        });
        await tx.businessConversation.update({
          where: { id: conv.id },
          data: {
            lastMessagePreview: (ev.bodyText || '[Instagram Media]').slice(0, 140),
            lastMessageAt: eventDate,
            lastOutboundAt: eventDate,
          },
        });
        publish('inbox:message', {
          conversationId: conv.id,
          messageId: echoMsg.id,
        });
        return {
          eventId: ev.providerEventId,
          eventKind: ev.eventKind,
          status: 'PROCESSED_ECHO',
          conversationId: conv.id,
          messageId: echoMsg.id,
        };
      }
      return {
        eventId: ev.providerEventId,
        eventKind: ev.eventKind,
        status: 'ECHO_NO_CONVERSATION',
      };
    }

    const senderScopedId = ev.senderScopedId;
    const assignments = channelAccount.branchAssignments;
    const defaultAssignments = assignments.filter((assignment) => assignment.isDefault);
    const defaultBranchId = assignments.length === 1
      ? assignments[0].branchId
      : defaultAssignments.length === 1 ? defaultAssignments[0].branchId : null;

    let identity = await tx.externalContactIdentity.findUnique({
      where: {
        organizationId_channelType_externalScopedId: {
          organizationId,
          channelType: MessagingChannelType.INSTAGRAM_META,
          externalScopedId: senderScopedId,
        },
      },
    });

    if (!identity) {
      let suggestedContactId: string | null = null;
      let matchConfidencePct = 0;
      let matchReason: string | null = null;
      const usernameGuess = ev.senderUsername?.trim();
      if (usernameGuess) {
        const contactMatch = await tx.crmContact.findFirst({
          where: {
            organizationId,
            OR: [
              { fullName: { equals: usernameGuess, mode: 'insensitive' } },
              { email: { startsWith: `${usernameGuess}@`, mode: 'insensitive' } },
            ],
          },
          select: { id: true, fullName: true },
        });
        if (contactMatch) {
          suggestedContactId = contactMatch.id;
          matchConfidencePct = 70;
          matchReason = `Name/handle similarity with CRM contact "${contactMatch.fullName}" (requires human approval)`;
        }
      }

      identity = await tx.externalContactIdentity.create({
        data: {
          organizationId,
          channelType: MessagingChannelType.INSTAGRAM_META,
          channelAccountId: channelAccount.id,
          externalScopedId: senderScopedId,
          username: ev.senderUsername ?? null,
          displayName: ev.senderDisplayName || (ev.senderUsername ? `@${ev.senderUsername}` : `IG User ${senderScopedId.slice(-6)}`),
          contactId: suggestedContactId,
          linkStatus: suggestedContactId ? 'REVIEW_SUGGESTED' : 'UNLINKED',
          matchConfidencePct,
          matchReason,
        },
      });
    }

    const linkedContactId = identity.linkStatus === 'LINKED' ? identity.contactId : null;
    const linkedCustomerId = identity.linkStatus === 'LINKED' ? identity.customerId : null;

    const isAdReferral = Boolean(ev.referral?.isAdExtended7d);
    const windowSource = isAdReferral
      ? 'AD_CLICK_7D'
      : ev.eventKind === 'STORY_REPLY'
        ? 'STORY_REPLY'
        : ev.eventKind === 'STORY_MENTION'
          ? 'STORY_MENTION'
          : ev.eventKind === 'POSTBACK'
            ? 'POSTBACK'
            : ev.eventKind === 'REFERRAL'
              ? 'REFERRAL'
              : 'ORGANIC_DM';

    const windowDurationMs = isAdReferral
      ? 7 * 24 * 60 * 60 * 1000
      : 24 * 60 * 60 * 1000;
    const candidateExpiry = new Date(eventDate.getTime() + windowDurationMs);

    const existingConv = await tx.businessConversation.findUnique({
      where: {
        organizationId_channelAccountId_externalThreadId: {
          organizationId,
          channelAccountId: channelAccount.id,
          externalThreadId: senderScopedId,
        },
      },
    });

    const effectiveWindowExpiresAt =
      existingConv?.windowExpiresAt && existingConv.windowExpiresAt > candidateExpiry
        ? existingConv.windowExpiresAt
        : candidateExpiry;

    const bodyText =
      ev.bodyText?.trim() ||
      (ev.eventKind === 'STORY_REPLY'
        ? '[Replied to your Instagram Story]'
        : ev.eventKind === 'STORY_MENTION'
          ? '[Mentioned you in an Instagram Story]'
          : ev.eventKind === 'REFERRAL'
            ? '[Started conversation via Instagram Referral]'
            : '[Instagram Media Message]');

    const classification = classifyTextAgainstRules(bodyText, []);

    let detectedBranchId = existingConv?.branchId ?? defaultBranchId;
    if (!detectedBranchId) {
      const branches = await tx.branch.findMany({
        where: { organizationId, id: { in: assignments.map((assignment) => assignment.branchId) } },
        select: { id: true, code: true, name: true },
      });
      const lower = bodyText.toLowerCase();
      const matched = branches.find(
        (b) =>
          lower.includes(b.name.toLowerCase()) ||
          lower.includes(b.code.toLowerCase()),
      );
      if (matched) detectedBranchId = matched.id;
    }

    const convTitle =
      identity.displayName ||
      (ev.senderUsername ? `@${ev.senderUsername}` : `IG ${senderScopedId.slice(-6)}`);

    const conv = existingConv
      ? await tx.businessConversation.update({
          where: { id: existingConv.id },
          data: {
            title: convTitle,
            branchId: existingConv.branchId ?? detectedBranchId,
            contactId: existingConv.contactId ?? linkedContactId,
            customerId: existingConv.customerId ?? linkedCustomerId,
            unreadCount: { increment: 1 },
            lastMessagePreview: bodyText.slice(0, 140),
            lastMessageAt: eventDate,
            lastInboundAt: eventDate,
            lastCustomerInboundAt: eventDate,
            windowSource: isAdReferral
              ? 'AD_CLICK_7D'
              : existingConv.windowSource ?? windowSource,
            windowExpiresAt: effectiveWindowExpiresAt,
            humanAgentEligible: true,
            status: existingConv.status === 'RESOLVED' ? 'OPEN' : existingConv.status,
          },
        })
      : await tx.businessConversation.create({
          data: {
            organizationId,
            branchId: detectedBranchId,
            channelAccountId: channelAccount.id,
            channelType: MessagingChannelType.INSTAGRAM_META,
            externalThreadId: senderScopedId,
            title: convTitle,
            contactId: linkedContactId,
            customerId: linkedCustomerId,
            status: 'OPEN',
            categoryTag: linkedCustomerId
              ? 'EXISTING_MEMBER'
              : classification.detectedIntent === 'PRICE_ENQUIRY' ||
                  classification.detectedIntent === 'TRIAL_BOOKING' ||
                  isAdReferral
                ? 'NEW_LEAD'
                : 'ENQUIRY',
            unreadCount: 1,
            lastMessagePreview: bodyText.slice(0, 140),
            lastMessageAt: eventDate,
            lastInboundAt: eventDate,
            lastCustomerInboundAt: eventDate,
            windowSource,
            windowExpiresAt: effectiveWindowExpiresAt,
            humanAgentEligible: true,
            isSimulated,
          },
        });

    let messageKind: BusinessMessageKind = 'TEXT';
    if (ev.eventKind === 'STORY_REPLY') messageKind = 'STORY_REPLY';
    else if (ev.eventKind === 'STORY_MENTION') messageKind = 'STORY_MENTION';
    else if (ev.mediaUrls && ev.mediaUrls.length > 0) {
      const t = ev.mediaUrls[0].type;
      if (t === 'image') messageKind = 'IMAGE';
      else if (t === 'video') messageKind = 'VIDEO';
      else if (t === 'audio') messageKind = 'AUDIO';
    }

    const msg = await tx.businessMessage.create({
      data: {
        organizationId,
        conversationId: conv.id,
        direction: 'INBOUND',
        messageKind,
        senderActorType: 'CUSTOMER',
        senderDisplay: convTitle,
        bodyText,
        providerMessageId: ev.providerMessageId ?? null,
        externalEventId: ev.providerEventId,
        state: 'DELIVERED',
        referralMetadataJson: ev.referral ? JSON.stringify(ev.referral) : null,
        isSimulated,
        occurredAt: eventDate,
      },
    });

    let leadId = conv.leadId;
    if (!leadId && !conv.customerId && detectedBranchId) {
      const defaultStage = await tx.crmPipelineStage.findFirst({
        where: { organizationId },
        orderBy: { createdAt: 'asc' },
      });
      if (defaultStage) {
        const contactForLead =
          conv.contactId ||
          (
            await tx.crmContact.create({
              data: {
                organizationId,
                branchId: detectedBranchId,
                contactCode: `IG-${randomUUID()}`,
                fullName: convTitle,
                createdByUserId: channelAccount.createdByUserId,
                notes: `Instagram scoped ID: ${senderScopedId}`,
              },
            })
          ).id;

        const lead = await tx.crmLeadRecord.create({
          data: {
            organizationId,
            branchId: detectedBranchId,
            contactId: contactForLead,
            pipelineId: defaultStage.pipelineId,
            currentStageId: defaultStage.id,
            leadNumber: `LD-IG-${randomUUID()}`,
            originalSource: 'INSTAGRAM',
            detectedIntent: classification.detectedIntent,
            status: 'OPEN',
            createdByUserId: channelAccount.createdByUserId,
            notes: ev.referral?.adTitle
              ? `Click-to-Direct Ad: ${ev.referral.adTitle}`
              : `Instagram ${windowSource}`,
          },
        });
        leadId = lead.id;

        await tx.businessConversation.update({
          where: { id: conv.id },
          data: {
            leadId: lead.id,
            contactId: conv.contactId ?? contactForLead,
            categoryTag: 'NEW_LEAD',
          },
        });

        if (identity.linkStatus === 'UNLINKED') {
          await tx.externalContactIdentity.update({
            where: { id: identity.id },
            data: {
              contactId: contactForLead,
              linkStatus: 'REVIEW_SUGGESTED',
              matchConfidencePct: 80,
              matchReason:
                'Auto-created CRM contact from Instagram DM enquiry (awaiting staff link verification)',
            },
          });
        }
      }
    }

    if (
      ev.referral ||
      ev.eventKind === 'STORY_REPLY' ||
      ev.eventKind === 'STORY_MENTION'
    ) {
      await tx.communicationReferral.create({
        data: {
          organizationId,
          channelAccountId: channelAccount.id,
          conversationId: conv.id,
          leadId: leadId ?? null,
          customerId: conv.customerId ?? null,
          sourceType: ev.referral?.sourceType ?? windowSource,
          adId: ev.referral?.adId ?? null,
          adTitle: ev.referral?.adTitle ?? null,
          campaignId: ev.referral?.campaignId ?? null,
          flowId: ev.referral?.flowId ?? null,
          refParam: ev.referral?.refParam ?? null,
          mediaUrlRedacted: redactCdnUrl(
            ev.referral?.mediaUrlRedacted ?? ev.mediaUrls?.[0]?.urlRedacted,
          ),
          isAdExtended7d: isAdReferral,
          firstInboundAt: eventDate,
          metadataJson: ev.referral ? JSON.stringify(ev.referral) : null,
        },
      });
    }

    const optOutEval = this.consentService.evaluateOptOutSignal(bodyText);
    if (optOutEval.status === 'OPT_OUT_CLEAR') {
      await this.consentService.recordOptOutTx(tx, {
        organizationId,
        contactId: conv.contactId,
        customerId: conv.customerId,
        externalIdentityId: identity.id,
        channelType: MessagingChannelType.INSTAGRAM_META,
        scope: ConsentScopeType.OPERATIONAL,
        source: 'INSTAGRAM_INBOUND',
        sourceEventId: ev.providerEventId,
        evidenceText: optOutEval.matchedPhrase ?? optOutEval.normalizedReason,
      });
      await tx.businessConversation.update({
        where: { id: conv.id },
        data: { categoryTag: 'OPTOUT' },
      });
    }

    publish('inbox:message', {
      conversationId: conv.id,
      messageId: msg.id,
      channelType: MessagingChannelType.INSTAGRAM_META,
      windowSource,
    });
    publish('inbox:conversation', {
      conversationId: conv.id,
      channelType: MessagingChannelType.INSTAGRAM_META,
    });

    return {
      eventId: ev.providerEventId,
      eventKind: ev.eventKind,
      status: 'PROCESSED_INBOUND',
      conversationId: conv.id,
      messageId: msg.id,
      leadId: leadId ?? undefined,
    };
  }

  async simulateInstagramWebhook(
    organizationId: string,
    channelAccountId: string,
    payload: Record<string, unknown>,
  ) {
    const acct = await this.prisma.channelAccount.findFirst({
      where: {
        id: channelAccountId,
        organizationId,
        isSimulated: true,
        channelType: MessagingChannelType.INSTAGRAM_META,
      },
    });
    if (!acct) {
      throw new NotFoundException('Instagram channel account not found.');
    }
    return this.processWebhookPayload({
      payload,
      channelAccountIdHint: acct.id,
      organizationIdHint: organizationId,
      isSimulated: true,
    });
  }
}
