import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  BusinessMessageKind,
  ConsentScopeType,
  MessagingChannelType,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  InstagramNormalizedEvent,
  MetaInstagramProviderAdapter,
} from '../messaging/meta-instagram-provider.adapter';
import { classifyTextAgainstRules } from '../crm/crm-classifier.util';
import { CommunicationConsentService } from './communication-consent.service';
import { CommunicationGateway } from './communication.gateway';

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
    params: {
      channelAccountIdHint?: string;
      organizationIdHint?: string;
    },
  ) {
    if (params.channelAccountIdHint) {
      const byId = await this.prisma.channelAccount.findFirst({
        where: {
          id: params.channelAccountIdHint,
          ...(params.organizationIdHint
            ? { organizationId: params.organizationIdHint }
            : {}),
          channelType: MessagingChannelType.INSTAGRAM_META,
        },
        include: {
          branchAssignments: {
            where: { isDefault: true },
            take: 1,
          },
          providerAuthorization: true,
        },
      });
      if (byId) return byId;
    }

    const igAccountIds = [ev.instagramAccountId, ev.recipientScopedId].filter(
      (x): x is string => Boolean(x && x.trim()),
    );
    if (igAccountIds.length > 0) {
      const auth = await this.prisma.providerAccountAuthorization.findFirst({
        where: {
          instagramAccountId: { in: igAccountIds },
          ...(params.organizationIdHint
            ? { organizationId: params.organizationIdHint }
            : {}),
        },
        include: {
          channelAccount: {
            include: {
              branchAssignments: { where: { isDefault: true }, take: 1 },
              providerAuthorization: true,
            },
          },
        },
      });
      if (auth?.channelAccount) return auth.channelAccount;
    }

    return null;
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
    const isSimulated = params.isSimulated ?? channelAccount.isSimulated;

    const existingAttempt = await this.prisma.businessMessage.findFirst({
      where: {
        organizationId,
        externalEventId: ev.providerEventId,
      },
      select: { id: true },
    });
    if (existingAttempt) {
      return {
        eventId: ev.providerEventId,
        eventKind: ev.eventKind,
        status: 'DUPLICATE_SKIPPED',
      };
    }

    const eventDate = ev.timestamp ?? new Date();

    if (ev.eventKind === 'MESSAGE_READ') {
      const senderId = ev.senderScopedId;
      if (senderId) {
        const conv = await this.prisma.businessConversation.findUnique({
          where: {
            organizationId_channelAccountId_externalThreadId: {
              organizationId,
              channelAccountId: channelAccount.id,
              externalThreadId: senderId,
            },
          },
        });
        if (conv) {
          await this.prisma.businessMessage.updateMany({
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
      await this.recordAttempt(
        organizationId,
        ev.providerEventId,
        ev.rawRedacted,
        'PROCESSED',
      );
      return {
        eventId: ev.providerEventId,
        eventKind: ev.eventKind,
        status: 'PROCESSED_READ',
      };
    }

    if (ev.eventKind === 'MESSAGE_REACTION' && ev.reactionTargetMid) {
      const targetMsg = await this.prisma.businessMessage.findFirst({
        where: {
          organizationId,
          providerMessageId: ev.reactionTargetMid,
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
        await this.prisma.businessMessage.update({
          where: { id: targetMsg.id },
          data: { reactionSummaryJson: JSON.stringify(currentReactions) },
        });
        this.gateway.publishEvent(organizationId, 'inbox:message', {
          conversationId: targetMsg.conversationId,
          messageId: targetMsg.id,
          reactionUpdated: true,
        });
      }
      await this.recordAttempt(
        organizationId,
        ev.providerEventId,
        ev.rawRedacted,
        'PROCESSED',
      );
      return {
        eventId: ev.providerEventId,
        eventKind: ev.eventKind,
        status: 'PROCESSED_REACTION',
      };
    }

    if (ev.eventKind === 'MESSAGE_EDIT' && ev.providerMessageId) {
      const targetMsg = await this.prisma.businessMessage.findFirst({
        where: {
          organizationId,
          providerMessageId: ev.providerMessageId,
        },
      });
      if (targetMsg) {
        await this.prisma.businessMessage.update({
          where: { id: targetMsg.id },
          data: {
            bodyText: ev.bodyText || targetMsg.bodyText,
            isEdited: true,
            editedAt: eventDate,
          },
        });
        this.gateway.publishEvent(organizationId, 'inbox:message', {
          conversationId: targetMsg.conversationId,
          messageId: targetMsg.id,
          edited: true,
        });
      }
      await this.recordAttempt(
        organizationId,
        ev.providerEventId,
        ev.rawRedacted,
        'PROCESSED',
      );
      return {
        eventId: ev.providerEventId,
        eventKind: ev.eventKind,
        status: 'PROCESSED_EDIT',
      };
    }

    if (ev.eventKind === 'MESSAGE_ECHO') {
      if (ev.providerMessageId) {
        const existingMsg = await this.prisma.businessMessage.findFirst({
          where: { organizationId, providerMessageId: ev.providerMessageId },
        });
        if (existingMsg) {
          await this.recordAttempt(
            organizationId,
            ev.providerEventId,
            ev.rawRedacted,
            'PROCESSED',
          );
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
      const conv = await this.prisma.businessConversation.findUnique({
        where: {
          organizationId_channelAccountId_externalThreadId: {
            organizationId,
            channelAccountId: channelAccount.id,
            externalThreadId: threadId,
          },
        },
      });
      if (conv) {
        const echoMsg = await this.prisma.businessMessage.create({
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
        await this.prisma.businessConversation.update({
          where: { id: conv.id },
          data: {
            lastMessagePreview: (ev.bodyText || '[Instagram Media]').slice(0, 140),
            lastMessageAt: eventDate,
            lastOutboundAt: eventDate,
          },
        });
        this.gateway.publishEvent(organizationId, 'inbox:message', {
          conversationId: conv.id,
          messageId: echoMsg.id,
        });
        await this.recordAttempt(
          organizationId,
          ev.providerEventId,
          ev.rawRedacted,
          'PROCESSED',
        );
        return {
          eventId: ev.providerEventId,
          eventKind: ev.eventKind,
          status: 'PROCESSED_ECHO',
          conversationId: conv.id,
          messageId: echoMsg.id,
        };
      }
      await this.recordAttempt(
        organizationId,
        ev.providerEventId,
        ev.rawRedacted,
        'PROCESSED',
      );
      return {
        eventId: ev.providerEventId,
        eventKind: ev.eventKind,
        status: 'ECHO_NO_CONVERSATION',
      };
    }

    const senderScopedId = ev.senderScopedId || `ig_unknown_${ev.providerEventId}`;
    const defaultBranchId = channelAccount.branchAssignments[0]?.branchId ?? null;

    let identity = await this.prisma.externalContactIdentity.findUnique({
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
        const contactMatch = await this.prisma.crmContact.findFirst({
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

      identity = await this.prisma.externalContactIdentity.create({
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

    const existingConv = await this.prisma.businessConversation.findUnique({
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
      const branches = await this.prisma.branch.findMany({
        where: { organizationId },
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
      ? await this.prisma.businessConversation.update({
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
      : await this.prisma.businessConversation.create({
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

    const msg = await this.prisma.businessMessage.create({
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
    if (!leadId && !conv.customerId) {
      const defaultStage = await this.prisma.crmPipelineStage.findFirst({
        where: { organizationId },
        orderBy: { createdAt: 'asc' },
      });
      if (defaultStage) {
        const contactForLead =
          conv.contactId ||
          (
            await this.prisma.crmContact.create({
              data: {
                organizationId,
                branchId: detectedBranchId,
                contactCode: `IG-${Date.now().toString(36).toUpperCase().slice(-6)}`,
                fullName: convTitle,
                createdByUserId: channelAccount.createdByUserId,
                notes: `Instagram scoped ID: ${senderScopedId}`,
              },
            })
          ).id;

        const lead = await this.prisma.crmLeadRecord.create({
          data: {
            organizationId,
            branchId: detectedBranchId,
            contactId: contactForLead,
            pipelineId: defaultStage.pipelineId,
            currentStageId: defaultStage.id,
            leadNumber: `LD-IG-${Date.now().toString(36).toUpperCase().slice(-6)}`,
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

        await this.prisma.businessConversation.update({
          where: { id: conv.id },
          data: {
            leadId: lead.id,
            contactId: conv.contactId ?? contactForLead,
            categoryTag: 'NEW_LEAD',
          },
        });

        if (identity.linkStatus === 'UNLINKED') {
          await this.prisma.externalContactIdentity.update({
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
      await this.prisma.communicationReferral.create({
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
      await this.consentService.recordDecision(
        organizationId,
        channelAccount.createdByUserId || 'SYSTEM',
        {
          action: 'OPT_OUT',
          scope: ConsentScopeType.OPERATIONAL,
          channelType: MessagingChannelType.INSTAGRAM_META,
          contactId: conv.contactId ?? undefined,
          customerId: conv.customerId ?? undefined,
          reason: `Inbound Instagram opt-out phrase (${optOutEval.matchedPhrase ?? optOutEval.normalizedReason})`,
        },
      );
      await this.prisma.businessConversation.update({
        where: { id: conv.id },
        data: { categoryTag: 'OPTOUT' },
      });
    }

    await this.recordAttempt(
      organizationId,
      ev.providerEventId,
      ev.rawRedacted,
      'PROCESSED',
    );

    this.gateway.publishEvent(organizationId, 'inbox:message', {
      conversationId: conv.id,
      messageId: msg.id,
      channelType: MessagingChannelType.INSTAGRAM_META,
      windowSource,
    });
    this.gateway.publishEvent(organizationId, 'inbox:conversation', {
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

  private async recordAttempt(
    _organizationId: string,
    _providerEventId: string,
    _payloadJson: Record<string, unknown>,
    _status: string,
  ) {
    // Dedup is enforced via BusinessMessage.externalEventId for inbound/echo messages.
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
      isSimulated: acct.isSimulated,
    });
  }
}
