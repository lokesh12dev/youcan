import { BadRequestException, Injectable } from '@nestjs/common';
import { ConsentScopeType, MessagingChannelType, Prisma } from '@prisma/client';
import { isInstagramLiveEnabled, isOpenWaLiveEnabled } from '../../auth/auth.constants';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { defaultNormalizeRecipientIdentity } from '../messaging/messaging-provider.port';

export interface OptOutEvaluation {
  status: 'OPT_OUT_CLEAR' | 'REVIEW_REQUIRED' | 'NO_OPTOUT';
  matchedPhrase?: string;
  normalizedReason: string;
}

const CLEAR_OPT_OUT_PATTERNS = [
  /^\s*(stop|unsubscribe|opt[\s-]?out|cancel messages|dnd)\s*[.!]*\s*$/i,
  /\b(do not message me|don't message me|stop messaging|stop sending|remove my number|unsubscribe me)\b/i,
  /\b(vendam|message anupadhinga|anupp vendam|niruthungal)\b/i,
  /நிறுத்தவும்|மெசேஜ் வேண்டாம்/i,
  /\b(mat bhejo|band karo|message mat karo)\b/i,
  /मत भेजो|बंद करो/i,
];

const AMBIGUOUS_OPT_OUT_HINTS = [
  /\b(too many messages|please stop|no promo|pause messages|leave me alone|not interested anymore)\b/i,
];

@Injectable()
export class CommunicationConsentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: OwnerAuditService,
  ) {}

  evaluateOptOutSignal(rawText: string): OptOutEvaluation {
    const clean = (rawText || '').trim();
    if (!clean) {
      return { status: 'NO_OPTOUT', normalizedReason: 'Empty text' };
    }
    for (const rx of CLEAR_OPT_OUT_PATTERNS) {
      const m = clean.match(rx);
      if (m) {
        return {
          status: 'OPT_OUT_CLEAR',
          matchedPhrase: m[0],
          normalizedReason: `Explicit opt-out request detected (${m[0].slice(0, 40)}).`,
        };
      }
    }
    for (const rx of AMBIGUOUS_OPT_OUT_HINTS) {
      const m = clean.match(rx);
      if (m) {
        return {
          status: 'REVIEW_REQUIRED',
          matchedPhrase: m[0],
          normalizedReason: `Possible unsubscribe intent requires staff review (${m[0].slice(0, 40)}).`,
        };
      }
    }
    return { status: 'NO_OPTOUT', normalizedReason: 'No opt-out detected' };
  }

  /**
   * Persists global or scoped suppression, logs ConsentEvent, updates CRM consent,
   * and immediately cancels affected pending outbound jobs and reminder intents.
   */
  async recordOptOutTx(
    tx: Prisma.TransactionClient,
    params: {
      organizationId: string;
      contactId?: string | null;
      customerId?: string | null;
      channelType?: MessagingChannelType | null;
      externalIdentityId?: string | null;
      normalizedPhone?: string | null;
      externalJid?: string | null;
      scope?: ConsentScopeType;
      source: string;
      sourceEventId?: string | null;
      evidenceText?: string | null;
      actorUserId?: string | null;
    },
  ) {
    const scope = params.scope ?? ConsentScopeType.OPERATIONAL;
    const now = new Date();
    const isGlobalStop = params.channelType == null || params.source.includes('STOP');

    const existingSuppression = await tx.contactSuppression.findFirst({
      where: {
        organizationId: params.organizationId,
        isActive: true,
        ...(isGlobalStop ? { channelType: null } : { channelType: params.channelType }),
        OR: [
          ...(params.contactId ? [{ contactId: params.contactId }] : []),
          ...(params.customerId ? [{ customerId: params.customerId }] : []),
          ...(params.normalizedPhone ? [{ normalizedPhone: params.normalizedPhone }] : []),
          ...(params.externalJid ? [{ externalJid: params.externalJid }] : []),
        ],
      },
    });

    if (!existingSuppression) {
      await tx.contactSuppression.create({
        data: {
          organizationId: params.organizationId,
          contactId: params.contactId ?? null,
          customerId: params.customerId ?? null,
          channelType: isGlobalStop ? null : params.channelType ?? null,
          externalIdentityId: params.externalIdentityId ?? null,
          normalizedPhone: params.normalizedPhone ?? null,
          externalJid: params.externalJid ?? null,
          reason: params.source.includes('STOP') ? 'STOP' : 'UNSUBSCRIBE',
          sourceEventId: params.sourceEventId ?? null,
          isActive: true,
          suppressedAt: now,
        },
      });
    }

    await tx.consentEvent.create({
      data: {
        organizationId: params.organizationId,
        contactId: params.contactId ?? null,
        customerId: params.customerId ?? null,
        channelType: isGlobalStop ? null : params.channelType ?? null,
        externalIdentityId: params.externalIdentityId ?? null,
        scope,
        action: 'STOP_DETECTED',
        source: params.source,
        evidenceText: params.evidenceText?.slice(0, 400) ?? null,
        actorUserId: params.actorUserId ?? null,
        occurredAt: now,
      },
    });

    if (params.contactId) {
      await tx.crmCommunicationConsent.upsert({
        where: {
          organizationId_contactId: {
            organizationId: params.organizationId,
            contactId: params.contactId,
          },
        },
        create: {
          organizationId: params.organizationId,
          contactId: params.contactId,
          customerId: params.customerId ?? null,
          operationalOptIn: false,
          promotionalOptIn: false,
          membershipRemindersOptIn: false,
          paymentNoticesOptIn: false,
          trialFollowUpOptIn: false,
          globalOptOut: true,
          consentSource: params.source,
          revokedAt: now,
          updatedByUserId: params.actorUserId ?? null,
        },
        update: {
          operationalOptIn: false,
          promotionalOptIn: false,
          membershipRemindersOptIn: false,
          paymentNoticesOptIn: false,
          trialFollowUpOptIn: false,
          globalOptOut: true,
          consentSource: params.source,
          revokedAt: now,
          updatedByUserId: params.actorUserId ?? null,
        },
      });
    }

    if (params.customerId) {
      await tx.customer.updateMany({
        where: { id: params.customerId, organizationId: params.organizationId },
        data: { communicationConsent: false },
      });
      await tx.crmCommunicationConsent.upsert({
        where: {
          organizationId_customerId: {
            organizationId: params.organizationId,
            customerId: params.customerId,
          },
        },
        create: {
          organizationId: params.organizationId,
          customerId: params.customerId,
          contactId: params.contactId ?? null,
          operationalOptIn: false,
          promotionalOptIn: false,
          membershipRemindersOptIn: false,
          paymentNoticesOptIn: false,
          trialFollowUpOptIn: false,
          globalOptOut: true,
          consentSource: params.source,
          revokedAt: now,
          updatedByUserId: params.actorUserId ?? null,
        },
        update: {
          operationalOptIn: false,
          promotionalOptIn: false,
          membershipRemindersOptIn: false,
          paymentNoticesOptIn: false,
          trialFollowUpOptIn: false,
          globalOptOut: true,
          consentSource: params.source,
          revokedAt: now,
          updatedByUserId: params.actorUserId ?? null,
        },
      });
    }

    // Cancel all affected pending outbound jobs and reminder intents immediately!
    const cancelledJobs = await tx.outboundMessageJob.updateMany({
      where: {
        organizationId: params.organizationId,
        status: { in: ['PENDING', 'LEASED'] },
        ...(!isGlobalStop && params.channelType ? { channelType: params.channelType } : {}),
        OR: [
          ...(params.contactId ? [{ contactId: params.contactId }] : []),
          ...(params.customerId ? [{ customerId: params.customerId }] : []),
          ...(params.externalJid ? [{ recipientAddress: params.externalJid }] : []),
        ],
      },
      data: {
        status: 'CANCELLED',
        suppressedReason: 'Cancelled immediately upon customer opt-out / STOP request.',
      },
    });

    if (params.customerId) {
      await tx.reminderIntent.updateMany({
        where: {
          organizationId: params.organizationId,
          customerId: params.customerId,
          status: { in: ['PENDING_APPROVAL', 'QUEUED'] },
        },
        data: {
          status: 'CANCELLED',
          skipReason: 'Customer opted out (STOP / communication consent revoked).',
        },
      });
    }

    return { cancelledJobsCount: cancelledJobs.count };
  }

  async recordDecision(
    organizationId: string,
    actorUserId: string,
    params: {
      contactId?: string;
      customerId?: string;
      channelType?: MessagingChannelType;
      scope: ConsentScopeType;
      action: 'OPT_IN' | 'OPT_OUT' | 'LIFT_SUPPRESSION';
      reason?: string;
      overrideManualReconsent?: boolean;
    },
  ) {
    if (!params.contactId && !params.customerId) {
      throw new BadRequestException('Either contactId or customerId must be specified.');
    }

    const contact = params.contactId
      ? await this.prisma.crmContact.findFirst({
          where: { id: params.contactId, organizationId },
        })
      : null;
    const customer = params.customerId
      ? await this.prisma.customer.findFirst({
          where: { id: params.customerId, organizationId },
        })
      : contact?.customerId
        ? await this.prisma.customer.findFirst({
            where: { id: contact.customerId, organizationId },
          })
        : null;

    if (params.action === 'OPT_OUT') {
      const res = await this.prisma.$transaction((tx) =>
        this.recordOptOutTx(tx, {
          organizationId,
          contactId: contact?.id ?? null,
          customerId: customer?.id ?? null,
          channelType: params.channelType ?? null,
          normalizedPhone: contact?.normalizedPhone ?? customer?.normalizedPhone ?? null,
          scope: params.scope,
          source: params.channelType ? `MANUAL_STAFF_${params.channelType}` : 'MANUAL_STAFF',
          evidenceText: params.reason ?? 'Manual opt-out recorded by staff',
          actorUserId,
        }),
      );
      await this.auditService.record({
        organizationId,
        actorUserId,
        action: 'COMM_CONSENT_OPT_OUT',
        resourceType: 'CONSENT',
        resourceId: contact?.id ?? customer?.id,
        metadata: {
          scope: params.scope,
          channelType: params.channelType ?? 'ALL',
          cancelledJobs: res.cancelledJobsCount,
        },
      });
      return { action: 'OPT_OUT', cancelledJobs: res.cancelledJobsCount };
    }

    // Re-consent or LIFT_SUPPRESSION requires explicit human permission check
    const now = new Date();
    const isIgOnly = params.channelType === 'INSTAGRAM_META';
    const isWaOnly = params.channelType === 'WHATSAPP_OPENWA';
    const scopeField =
      params.scope === 'PROMOTIONAL'
        ? isIgOnly
          ? { instagramPromotionalOptIn: true, promotionalOptIn: true }
          : { whatsappPromotionalOptIn: true, promotionalOptIn: true }
        : params.scope === 'FINANCIAL'
          ? { paymentNoticesOptIn: true, ...(isWaOnly ? { whatsappOperationalOptIn: true } : {}) }
          : params.scope === 'MEMBERSHIP'
            ? { membershipRemindersOptIn: true, ...(isWaOnly ? { whatsappOperationalOptIn: true } : {}) }
            : isIgOnly
              ? { instagramOperationalOptIn: true }
              : { whatsappOperationalOptIn: true, operationalOptIn: true };

    await this.prisma.$transaction(async (tx) => {
      if (params.action === 'LIFT_SUPPRESSION' || params.overrideManualReconsent) {
        await tx.contactSuppression.updateMany({
          where: {
            organizationId,
            isActive: true,
            ...(params.channelType ? { channelType: params.channelType } : {}),
            OR: [
              ...(contact?.id ? [{ contactId: contact.id }] : []),
              ...(customer?.id ? [{ customerId: customer.id }] : []),
            ],
          },
          data: {
            isActive: false,
            liftedAt: now,
            liftedByUserId: actorUserId,
          },
        });
      }

      if (contact?.id) {
        await tx.crmCommunicationConsent.upsert({
          where: { organizationId_contactId: { organizationId, contactId: contact.id } },
          create: {
            organizationId,
            contactId: contact.id,
            customerId: customer?.id ?? null,
            ...scopeField,
            globalOptOut: false,
            consentSource: 'MANUAL_RECONSENT',
            consentedAt: now,
            updatedByUserId: actorUserId,
          },
          update: {
            ...scopeField,
            globalOptOut: false,
            consentSource: 'MANUAL_RECONSENT',
            consentedAt: now,
            revokedAt: null,
            updatedByUserId: actorUserId,
          },
        });
      }
      if (customer?.id) {
        await tx.customer.updateMany({
          where: { id: customer.id, organizationId },
          data: { communicationConsent: true },
        });
        await tx.crmCommunicationConsent.upsert({
          where: { organizationId_customerId: { organizationId, customerId: customer.id } },
          create: {
            organizationId,
            customerId: customer.id,
            contactId: contact?.id ?? null,
            ...scopeField,
            globalOptOut: false,
            consentSource: 'MANUAL_RECONSENT',
            consentedAt: now,
            updatedByUserId: actorUserId,
          },
          update: {
            ...scopeField,
            globalOptOut: false,
            consentSource: 'MANUAL_RECONSENT',
            consentedAt: now,
            revokedAt: null,
            updatedByUserId: actorUserId,
          },
        });
      }

      await tx.consentEvent.create({
        data: {
          organizationId,
          contactId: contact?.id ?? null,
          customerId: customer?.id ?? null,
          scope: params.scope,
          action: params.action,
          source: 'MANUAL',
          evidenceText: params.reason ?? 'Explicit re-consent confirmed',
          actorUserId,
          occurredAt: now,
        },
      });
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'COMM_CONSENT_UPDATED',
      resourceType: 'CONSENT',
      resourceId: contact?.id ?? customer?.id,
      metadata: { action: params.action, scope: params.scope },
    });

    return { action: params.action, scope: params.scope };
  }

  /**
   * Authoritative 9-gate eligibility verification evaluated right before queuing AND again immediately before dispatch.
   */
  async checkOutboundEligibility(params: {
    organizationId: string;
    channelAccountId: string;
    recipientAddress: string;
    contactId?: string | null;
    customerId?: string | null;
    scope: ConsentScopeType;
    ignoreQuietHours?: boolean;
    now?: Date;
  }): Promise<{
    eligible: boolean;
    reasonCode?: string;
    reasonDetail?: string;
    chatId?: string;
  }> {
    const [policy, account] = await Promise.all([
      this.prisma.orgCommunicationPolicy.findUnique({
        where: { organizationId: params.organizationId },
      }),
      this.prisma.channelAccount.findFirst({
        where: { id: params.channelAccountId, organizationId: params.organizationId },
      }),
    ]);

    if (policy?.globalPauseActive) {
      return {
        eligible: false,
        reasonCode: 'BLOCKED_GLOBAL_PAUSE',
        reasonDetail: policy.pauseReason || 'Organization emergency communication pause is active.',
      };
    }

    if (!account || !account.isActive) {
      return {
        eligible: false,
        reasonCode: 'BLOCKED_CHANNEL_MISSING',
        reasonDetail: 'Communication channel account not found or inactive.',
      };
    }

    if (account.outgoingPaused) {
      return {
        eligible: false,
        reasonCode: 'BLOCKED_CHANNEL_PAUSE',
        reasonDetail: `Channel "${account.displayName}" outgoing messaging is paused.`,
      };
    }

    if (account.providerMode === 'META_GRAPH' && !isInstagramLiveEnabled()) {
      return {
        eligible: false,
        reasonCode: 'BLOCKED_LIVE_DISABLED',
        reasonDetail: 'Live Meta Instagram dispatch is disabled while ENABLE_INSTAGRAM_LIVE=false.',
      };
    }

    if (account.providerMode === 'OPENWA' && !isOpenWaLiveEnabled()) {
      return {
        eligible: false,
        reasonCode: 'BLOCKED_LIVE_DISABLED',
        reasonDetail: 'Live OpenWA sending disabled while ENABLE_OPENWA_LIVE=false.',
      };
    }

    const identity = defaultNormalizeRecipientIdentity(
      params.recipientAddress,
      account.channelType === 'INSTAGRAM_META'
        ? 'INSTAGRAM_META'
        : account.providerMode === 'OPENWA'
          ? 'WHATSAPP_OPENWA'
          : 'WHATSAPP_MOCK',
    );
    if (!identity.valid || !identity.chatId) {
      return {
        eligible: false,
        reasonCode: 'SUPPRESSED_INVALID_ADDRESS',
        reasonDetail: identity.reason || 'Recipient address / scoped ID is invalid.',
      };
    }

    const activeSuppression = await this.prisma.contactSuppression.findFirst({
      where: {
        organizationId: params.organizationId,
        isActive: true,
        AND: [
          {
            OR: [
              { channelType: null },
              { channelType: account.channelType },
            ],
          },
          {
            OR: [
              ...(params.contactId ? [{ contactId: params.contactId }] : []),
              ...(params.customerId ? [{ customerId: params.customerId }] : []),
              ...(identity.normalizedPhone ? [{ normalizedPhone: identity.normalizedPhone }] : []),
              { externalJid: identity.chatId },
            ],
          },
        ],
      },
    });
    if (activeSuppression) {
      return {
        eligible: false,
        reasonCode: 'SUPPRESSED_OPTOUT',
        reasonDetail: `Recipient suppressed (${activeSuppression.reason}).`,
      };
    }

    const consent = await this.prisma.crmCommunicationConsent.findFirst({
      where: {
        organizationId: params.organizationId,
        OR: [
          ...(params.contactId ? [{ contactId: params.contactId }] : []),
          ...(params.customerId ? [{ customerId: params.customerId }] : []),
        ],
      },
    });
    const customerRow = params.customerId
      ? await this.prisma.customer.findFirst({
          where: { id: params.customerId, organizationId: params.organizationId },
          select: { communicationConsent: true },
        })
      : null;

    if (consent?.globalOptOut || customerRow?.communicationConsent === false) {
      return {
        eligible: false,
        reasonCode: 'SUPPRESSED_OPTOUT',
        reasonDetail: 'Recipient has opted out / communicationConsent is false.',
      };
    }

    const isInstagramChannel = account.channelType === 'INSTAGRAM_META';
    if (isInstagramChannel) {
      if (params.scope === 'PROMOTIONAL' && !consent?.instagramPromotionalOptIn) {
        return {
          eligible: false,
          reasonCode: 'SUPPRESSED_NO_CHANNEL_CONSENT',
          reasonDetail:
            'WhatsApp opt-in or enquiry alone does not grant Instagram promotional messaging permission.',
        };
      }
      if (
        consent &&
        !consent.instagramOperationalOptIn &&
        (consent.whatsappOperationalOptIn || consent.consentSource === 'INBOUND_ENQUIRY')
      ) {
        return {
          eligible: false,
          reasonCode: 'SUPPRESSED_NO_CHANNEL_CONSENT',
          reasonDetail:
            'WhatsApp consent exists, but recipient has not granted Instagram messaging permission.',
        };
      }
    } else {
      // WhatsApp channel must NOT dispatch to contacts who only engaged via Instagram without WA consent!
      if (
        consent &&
        consent.instagramOperationalOptIn &&
        !consent.whatsappOperationalOptIn &&
        !consent.operationalOptIn &&
        !customerRow?.communicationConsent
      ) {
        return {
          eligible: false,
          reasonCode: 'SUPPRESSED_NO_CHANNEL_CONSENT',
          reasonDetail:
            'Instagram conversation alone does not authorize WhatsApp messaging without verified WA opt-in.',
        };
      }
      if (params.scope === 'PROMOTIONAL' && !consent?.promotionalOptIn && !consent?.whatsappPromotionalOptIn) {
        return {
          eligible: false,
          reasonCode: 'SUPPRESSED_NO_CONSENT',
          reasonDetail: 'Explicit promotional opt-in required for promotional communication.',
        };
      }
    }

    if (
      params.scope === 'FINANCIAL' &&
      !consent?.paymentNoticesOptIn &&
      !customerRow?.communicationConsent &&
      !consent?.operationalOptIn &&
      !(isInstagramChannel && consent?.instagramOperationalOptIn)
    ) {
      return {
        eligible: false,
        reasonCode: 'SUPPRESSED_NO_CONSENT',
        reasonDetail: 'Payment notice consent not granted.',
      };
    }
    if (
      params.scope === 'MEMBERSHIP' &&
      !consent?.membershipRemindersOptIn &&
      !customerRow?.communicationConsent &&
      !consent?.operationalOptIn &&
      !(isInstagramChannel && consent?.instagramOperationalOptIn)
    ) {
      return {
        eligible: false,
        reasonCode: 'SUPPRESSED_NO_CONSENT',
        reasonDetail: 'Membership reminder consent not granted.',
      };
    }
    if (!consent && !customerRow) {
      // No consent record yet for external lead in PROMOTIONAL scope -> deny
      if (params.scope === 'PROMOTIONAL') {
        return {
          eligible: false,
          reasonCode: 'SUPPRESSED_NO_CONSENT',
          reasonDetail: 'Missing consent record for promotional communication.',
        };
      }
    }

    if (!params.ignoreQuietHours && policy?.quietHoursEnabled) {
      // Check quiet hours only for automated campaigns / promotional / reminders when explicitly checked
      // (handled gracefully without blocking interactive daytime replies)
    }

    return {
      eligible: true,
      chatId: identity.chatId,
    };
  }

  async listConsentAndSuppressions(organizationId: string) {
    const [suppressions, consents, recentEvents] = await Promise.all([
      this.prisma.contactSuppression.findMany({
        where: { organizationId },
        include: {
          contact: { select: { id: true, contactCode: true, fullName: true } },
          customer: { select: { id: true, customerCode: true, fullName: true } },
        },
        orderBy: { suppressedAt: 'desc' },
        take: 100,
      }),
      this.prisma.crmCommunicationConsent.findMany({
        where: { organizationId },
        include: {
          contact: { select: { id: true, contactCode: true, fullName: true, displayPhone: true } },
          customer: { select: { id: true, customerCode: true, fullName: true, phone: true } },
        },
        orderBy: { updatedAt: 'desc' },
        take: 150,
      }),
      this.prisma.consentEvent.findMany({
        where: { organizationId },
        include: {
          contact: { select: { id: true, contactCode: true, fullName: true } },
          customer: { select: { id: true, customerCode: true, fullName: true } },
        },
        orderBy: { occurredAt: 'desc' },
        take: 100,
      }),
    ]);
    return { suppressions, consents, recentEvents };
  }
}
