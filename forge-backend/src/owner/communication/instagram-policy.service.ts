import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { isInstagramLiveEnabled } from '../../auth/auth.constants';

export interface InstagramPolicyEvaluationInput {
  organizationId: string;
  channelAccountId: string;
  conversationId: string;
  actorUserId?: string;
  jobId?: string;
  messageKind: 'TEXT' | 'IMAGE' | 'DOCUMENT' | 'AUDIO' | 'VIDEO';
  purpose: 'ENQUIRY' | 'SUPPORT' | 'MEMBERSHIP' | 'FINANCIAL' | 'OPERATIONAL' | 'PROMOTIONAL';
  isManualHumanReply: boolean;
  isBulkCampaign?: boolean;
  requestHumanAgentTag?: boolean;
  recordAuditEvent?: boolean;
  now?: Date;
}

export interface InstagramPolicyEvaluationResult {
  allowed: boolean;
  policyVersion: string;
  windowKind: 'STANDARD_24H' | 'AD_CLICK_7D' | 'HUMAN_AGENT_7D' | 'EXPIRED' | 'NONE';
  outcome:
    | 'ALLOWED'
    | 'ALLOWED_AD_7D'
    | 'ALLOWED_HUMAN_AGENT'
    | 'BLOCKED_EXPIRED'
    | 'BLOCKED_AUTOMATION_HUMAN_AGENT'
    | 'BLOCKED_ACCOUNT_DISCONNECTED'
    | 'BLOCKED_UNSUPPORTED_PDF'
    | 'BLOCKED_UNSUPPORTED_BULK';
  policyTagUsed: 'STANDARD' | 'AD_EXTENDED_7D' | 'HUMAN_AGENT' | null;
  windowExpiresAt: Date | null;
  lastCustomerInboundAt: Date | null;
  reasonCode: string;
  reasonDetail: string;
  suggestedAlternativeChannel: 'WHATSAPP' | null;
}

const STANDARD_WINDOW_MS = 24 * 60 * 60 * 1000;
const EXTENDED_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const POLICY_VERSION = 'IG_META_2026_09';

/**
 * Mandatory Instagram Messaging Policy Engine.
 * Enforces:
 * - Standard 24h DM/Story Care Window
 * - Verified Click-to-Direct Ad 7-day extension ONLY when backed by ad referral metadata
 * - Manual-only HUMAN_AGENT 7-day support override (strictly blocked for automations & promos)
 * - Capability & channel-state checks (no direct PDF uploads, no disconnected token dispatch, no IG cold bulk promos)
 */
@Injectable()
export class InstagramPolicyService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Computes canonical window boundary upon customer-initiated inbound activity.
   * Preserves existing longer valid window if an earlier ad-click thread is already active.
   */
  computeWindowFromInbound(params: {
    eventTimestamp: Date;
    sourceType: string;
    isAdExtended7d: boolean;
    existingWindowSource?: string | null;
    existingWindowExpiresAt?: Date | null;
  }): { windowSource: string; windowExpiresAt: Date } {
    const standardExp = new Date(params.eventTimestamp.getTime() + STANDARD_WINDOW_MS);
    const adExp = new Date(params.eventTimestamp.getTime() + EXTENDED_WINDOW_MS);

    let nextSource = params.sourceType || 'ORGANIC_DM';
    let nextExpiry = params.isAdExtended7d ? adExp : standardExp;
    if (params.isAdExtended7d) {
      nextSource = 'AD_CLICK_7D';
    }

    if (
      params.existingWindowSource === 'AD_CLICK_7D' &&
      params.existingWindowExpiresAt &&
      params.existingWindowExpiresAt.getTime() > nextExpiry.getTime()
    ) {
      nextSource = 'AD_CLICK_7D';
      nextExpiry = params.existingWindowExpiresAt;
    }

    return { windowSource: nextSource, windowExpiresAt: nextExpiry };
  }

  async evaluateOutbound(
    input: InstagramPolicyEvaluationInput,
  ): Promise<InstagramPolicyEvaluationResult> {
    const now = input.now ?? new Date();
    const [account, conversation, providerAuth, adReferral] = await Promise.all([
      this.prisma.channelAccount.findFirst({
        where: { id: input.channelAccountId, organizationId: input.organizationId },
      }),
      this.prisma.businessConversation.findFirst({
        where: { id: input.conversationId, organizationId: input.organizationId },
      }),
      this.prisma.providerAccountAuthorization.findFirst({
        where: { channelAccountId: input.channelAccountId, organizationId: input.organizationId },
      }),
      this.prisma.communicationReferral.findFirst({
        where: {
          conversationId: input.conversationId,
          organizationId: input.organizationId,
          isAdExtended7d: true,
        },
        orderBy: { firstInboundAt: 'asc' },
      }),
    ]);

    if (!account || account.channelType !== 'INSTAGRAM_META' || !conversation ||
        conversation.channelAccountId !== account.id || conversation.channelType !== 'INSTAGRAM_META') {
      return this.finish(input, {
        allowed: false,
        policyVersion: POLICY_VERSION,
        windowKind: 'NONE',
        outcome: 'BLOCKED_ACCOUNT_DISCONNECTED',
        policyTagUsed: null,
        windowExpiresAt: null,
        lastCustomerInboundAt: null,
        reasonCode: 'MISSING_CHANNEL_OR_THREAD',
        reasonDetail: 'Instagram account or conversation not found in organization.',
        suggestedAlternativeChannel: null,
      });
    }

    // 1. Disconnected / Revoked / Expired Token Check
    const usableState =
      account.connectionState === 'CONNECTED' || account.connectionState === 'SIMULATED';
    const tokenExpired =
      providerAuth?.tokenExpiresAt && providerAuth.tokenExpiresAt.getTime() <= now.getTime();
    const authRevoked =
      providerAuth &&
      (providerAuth.permissionsHealth === 'REVOKED' ||
        providerAuth.permissionsHealth === 'EXPIRED' ||
        Boolean(providerAuth.revokedAt));

    if (!providerAuth || !usableState || tokenExpired || authRevoked || !account.isActive || account.outgoingPaused) {
      const code = tokenExpired
        ? 'IG_TOKEN_EXPIRED'
        : authRevoked
          ? 'IG_AUTHORIZATION_REVOKED'
          : `IG_ACCOUNT_${account.connectionState}`;
      return this.finish(input, {
        allowed: false,
        policyVersion: POLICY_VERSION,
        windowKind: 'NONE',
        outcome: 'BLOCKED_ACCOUNT_DISCONNECTED',
        policyTagUsed: null,
        windowExpiresAt: conversation.windowExpiresAt,
        lastCustomerInboundAt: conversation.lastCustomerInboundAt,
        reasonCode: code,
        reasonDetail:
          tokenExpired || authRevoked
            ? 'Instagram OAuth authorization expired or revoked. Reauthorize before sending.'
            : `Instagram channel account is ${account.connectionState}. Reconnect or enable simulator.`,
        suggestedAlternativeChannel: null,
      });
    }

    if (account.providerMode === 'META_GRAPH' && !isInstagramLiveEnabled()) {
      return this.finish(input, {
        allowed: false,
        policyVersion: POLICY_VERSION,
        windowKind: 'NONE',
        outcome: 'BLOCKED_ACCOUNT_DISCONNECTED',
        policyTagUsed: null,
        windowExpiresAt: conversation.windowExpiresAt,
        lastCustomerInboundAt: conversation.lastCustomerInboundAt,
        reasonCode: 'IG_LIVE_FLAG_DISABLED',
        reasonDetail: 'Live Meta Instagram transmission requires ENABLE_INSTAGRAM_LIVE=true.',
        suggestedAlternativeChannel: null,
      });
    }

    // 2. Direct PDF / Document upload unsupported on Instagram
    if (input.messageKind === 'DOCUMENT') {
      return this.finish(input, {
        allowed: false,
        policyVersion: POLICY_VERSION,
        windowKind: conversation.windowExpiresAt && conversation.windowExpiresAt > now ? 'STANDARD_24H' : 'EXPIRED',
        outcome: 'BLOCKED_UNSUPPORTED_PDF',
        policyTagUsed: null,
        windowExpiresAt: conversation.windowExpiresAt,
        lastCustomerInboundAt: conversation.lastCustomerInboundAt,
        reasonCode: 'IG_DIRECT_PDF_UNSUPPORTED',
        reasonDetail:
          'Instagram DM does not support arbitrary PDF document uploads. Generate a protected DocumentAccessRequest link or use WhatsApp.',
        suggestedAlternativeChannel: 'WHATSAPP',
      });
    }

    // 3. Cold/Bulk Campaigns disallowed on Instagram in Phase 7
    if (input.isBulkCampaign) {
      return this.finish(input, {
        allowed: false,
        policyVersion: POLICY_VERSION,
        windowKind: 'NONE',
        outcome: 'BLOCKED_UNSUPPORTED_BULK',
        policyTagUsed: null,
        windowExpiresAt: conversation.windowExpiresAt,
        lastCustomerInboundAt: conversation.lastCustomerInboundAt,
        reasonCode: 'IG_BULK_CAMPAIGNS_DISALLOWED',
        reasonDetail:
          'Instagram bulk outbound campaigns are strictly blocked in Phase 7. Only responsive conversational replies are permitted.',
        suggestedAlternativeChannel: 'WHATSAPP',
      });
    }

    // 4. Customer Inbound Window Check (24h Standard vs Verified 7d Click-to-Direct Ad vs Manual Human Agent)
    const lastInbound = conversation.lastCustomerInboundAt ?? conversation.lastInboundAt;
    if (!lastInbound) {
      return this.finish(input, {
        allowed: false,
        policyVersion: POLICY_VERSION,
        windowKind: 'NONE',
        outcome: 'BLOCKED_EXPIRED',
        policyTagUsed: null,
        windowExpiresAt: null,
        lastCustomerInboundAt: null,
        reasonCode: 'IG_NO_CUSTOMER_INBOUND',
        reasonDetail:
          'Customer must initiate an Instagram conversation before the gym can reply.',
        suggestedAlternativeChannel: null,
      });
    }

    const standardExpiry = new Date(lastInbound.getTime() + STANDARD_WINDOW_MS);
    const adOriginExpiry = adReferral
      ? new Date(adReferral.firstInboundAt.getTime() + EXTENDED_WINDOW_MS)
      : null;

    // 4a. Within standard 24h care window
    if (now.getTime() <= standardExpiry.getTime()) {
      return this.finish(input, {
        allowed: true,
        policyVersion: POLICY_VERSION,
        windowKind: 'STANDARD_24H',
        outcome: 'ALLOWED',
        policyTagUsed: 'STANDARD',
        windowExpiresAt: adOriginExpiry && adOriginExpiry > standardExpiry ? adOriginExpiry : standardExpiry,
        lastCustomerInboundAt: lastInbound,
        reasonCode: 'WITHIN_24H_WINDOW',
        reasonDetail: 'Within 24-hour standard Instagram customer messaging window.',
        suggestedAlternativeChannel: null,
      });
    }

    // 4b. Within verified 7-day Click-to-Direct Ad extended window (explicitly excludes promotional cold override when false)
    if (adOriginExpiry && now.getTime() <= adOriginExpiry.getTime()) {
      return this.finish(input, {
        allowed: true,
        policyVersion: POLICY_VERSION,
        windowKind: 'AD_CLICK_7D',
        outcome: 'ALLOWED_AD_7D',
        policyTagUsed: 'AD_EXTENDED_7D',
        windowExpiresAt: adOriginExpiry,
        lastCustomerInboundAt: lastInbound,
        reasonCode: 'WITHIN_CLICK_TO_AD_7D_WINDOW',
        reasonDetail: `Within 7-day Click-to-Direct ad referral window (Ad ${adReferral?.adId ?? 'verified'}).`,
        suggestedAlternativeChannel: null,
      });
    }

    // 4c. Outside standard & ad windows -> evaluate strict HUMAN_AGENT manual support tag
    const humanAgentCutoff = new Date(lastInbound.getTime() + EXTENDED_WINDOW_MS);
    if (input.requestHumanAgentTag) {
      if (!input.isManualHumanReply) {
        return this.finish(input, {
          allowed: false,
          policyVersion: POLICY_VERSION,
          windowKind: 'EXPIRED',
          outcome: 'BLOCKED_AUTOMATION_HUMAN_AGENT',
          policyTagUsed: null,
          windowExpiresAt: adOriginExpiry ?? standardExpiry,
          lastCustomerInboundAt: lastInbound,
          reasonCode: 'IG_HUMAN_AGENT_AUTOMATION_FORBIDDEN',
          reasonDetail:
            'HUMAN_AGENT tag is strictly prohibited for automated workflows, reminders, or scheduled sends.',
          suggestedAlternativeChannel: 'WHATSAPP',
        });
      }
      if (input.purpose === 'PROMOTIONAL') {
        return this.finish(input, {
          allowed: false,
          policyVersion: POLICY_VERSION,
          windowKind: 'EXPIRED',
          outcome: 'BLOCKED_AUTOMATION_HUMAN_AGENT',
          policyTagUsed: null,
          windowExpiresAt: adOriginExpiry ?? standardExpiry,
          lastCustomerInboundAt: lastInbound,
          reasonCode: 'IG_HUMAN_AGENT_PROMO_FORBIDDEN',
          reasonDetail: 'Promotional offers cannot use the HUMAN_AGENT support tag after window expiry.',
          suggestedAlternativeChannel: 'WHATSAPP',
        });
      }
      const accountAllowsHumanAgent =
        conversation.humanAgentEligible ||
        Boolean(providerAuth?.humanAgentAuthorized) ||
        account.providerMode === 'INSTAGRAM_SIMULATOR';
      if (!accountAllowsHumanAgent) {
        return this.finish(input, {
          allowed: false,
          policyVersion: POLICY_VERSION,
          windowKind: 'EXPIRED',
          outcome: 'BLOCKED_EXPIRED',
          policyTagUsed: null,
          windowExpiresAt: adOriginExpiry ?? standardExpiry,
          lastCustomerInboundAt: lastInbound,
          reasonCode: 'IG_HUMAN_AGENT_NOT_AUTHORIZED',
          reasonDetail: 'HUMAN_AGENT capability is not authorized for this conversation/app configuration.',
          suggestedAlternativeChannel: 'WHATSAPP',
        });
      }
      if (now.getTime() <= humanAgentCutoff.getTime()) {
        return this.finish(input, {
          allowed: true,
          policyVersion: POLICY_VERSION,
          windowKind: 'HUMAN_AGENT_7D',
          outcome: 'ALLOWED_HUMAN_AGENT',
          policyTagUsed: 'HUMAN_AGENT',
          windowExpiresAt: humanAgentCutoff,
          lastCustomerInboundAt: lastInbound,
          reasonCode: 'HUMAN_AGENT_MANUAL_SUPPORT',
          reasonDetail: 'Allowed under manual HUMAN_AGENT customer support tag (within 7 days of last inbound).',
          suggestedAlternativeChannel: null,
        });
      }
    }

    return this.finish(input, {
      allowed: false,
      policyVersion: POLICY_VERSION,
      windowKind: 'EXPIRED',
      outcome: 'BLOCKED_EXPIRED',
      policyTagUsed: null,
      windowExpiresAt: adOriginExpiry ?? standardExpiry,
      lastCustomerInboundAt: lastInbound,
      reasonCode: 'IG_MESSAGING_WINDOW_EXPIRED',
      reasonDetail:
        'Instagram messaging window expired (24h standard / 7d ad or human support limit). Draft preserved; await new customer DM or send via consented WhatsApp.',
      suggestedAlternativeChannel: 'WHATSAPP',
    });
  }

  private async finish(
    input: InstagramPolicyEvaluationInput,
    result: InstagramPolicyEvaluationResult,
  ): Promise<InstagramPolicyEvaluationResult> {
    if (input.recordAuditEvent !== false && input.conversationId) {
      await this.prisma.messagingWindowEvent.create({
        data: {
          organizationId: input.organizationId,
          conversationId: input.conversationId,
          jobId: input.jobId ?? null,
          policyVersion: result.policyVersion,
          windowKind: result.windowKind,
          windowExpiresAt: result.windowExpiresAt,
          outcome: result.outcome,
          reason: result.reasonDetail,
          actorUserId: input.actorUserId ?? null,
        },
      });
    }
    return result;
  }
}
