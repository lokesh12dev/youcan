import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';
import { isInstagramLiveEnabled } from '../../auth/auth.constants';
import { InstagramTokenCryptoService } from './instagram-token-crypto.service';
import {
  defaultNormalizeRecipientIdentity,
  MessagingProviderAdapter,
  OutboundDispatchResult,
  OutboundMessageRequest,
  ProviderCapabilityReport,
  SupportedChannelKind,
  SupportedWhatsAppEngine,
} from './messaging-provider.port';

export interface InstagramNormalizedEvent {
  eventKind:
    | 'MESSAGE_RECEIVED'
    | 'MESSAGE_ECHO'
    | 'STORY_REPLY'
    | 'STORY_MENTION'
    | 'POST_SHARE'
    | 'POSTBACK'
    | 'MESSAGE_REACTION'
    | 'MESSAGE_EDIT'
    | 'MESSAGE_READ'
    | 'REFERRAL'
    | 'UNKNOWN';
  providerEventId: string;
  providerMessageId: string | null;
  instagramAccountId: string;
  senderScopedId: string | null;
  senderUsername?: string | null;
  senderDisplayName?: string | null;
  recipientScopedId: string | null;
  threadId: string | null;
  bodyText: string;
  messageType: string;
  quotedProviderMessageId: string | null;
  reactionEmoji: string | null;
  reactionAction: string | null;
  reactionTargetMid: string | null;
  mediaUrls: Array<{ type: string; urlRedacted: string; safeCdnHost: boolean }>;
  referral?: {
    sourceType:
      | 'CLICK_TO_IG_AD'
      | 'ORGANIC_DM'
      | 'STORY_REPLY'
      | 'STORY_MENTION'
      | 'POST_SHARE'
      | 'ICEBREAKER'
      | 'REF_LINK';
    adId?: string;
    adTitle?: string;
    campaignId?: string;
    flowId?: string;
    refParam?: string;
    mediaUrlRedacted?: string;
    isAdExtended7d: boolean;
  } | null;
  timestamp: Date;
  rawRedacted: Record<string, unknown>;
}

export interface InstagramCapabilityMatrix {
  provider: string;
  graphVersion: string;
  preferredLoginMode: 'INSTAGRAM_LOGIN';
  secondaryLoginMode: 'FACEBOOK_LOGIN';
  liveEnabled: boolean;
  requiredPermissions: string[];
  supportsText: boolean;
  supportsImageUrl: boolean;
  supportsVideoUrl: boolean;
  supportsAudioUrl: boolean;
  supportsDocumentPdf: boolean;
  supportsStoryReplyWebhook: boolean;
  supportsStoryMentionWebhook: boolean;
  supportsPostShare: boolean;
  supportsReactions: boolean;
  supportsMessageEditWebhook: boolean;
  supportsReadAckWebhook: boolean;
  supportsAdReferralAttribution: boolean;
  supportsBulkColdOutreach: boolean;
  messagingWindows: {
    standardHours: number;
    clickToDirectAdDays: number;
    humanAgentSupportDays: number;
  };
  notes: string[];
}

const ALLOWED_META_CDN_HOST_PATTERN =
  /^([a-z0-9-]+\.)*(cdninstagram\.com|fbcdn\.net|instagram\.com|facebook\.com|fbsbx\.com)$/i;

/**
 * Official Meta Instagram API with Instagram Login adapter + compatible Instagram Simulator.
 *
 * Verified Meta API paths (Graph v26.0):
 * - Authorize (Instagram Login): https://www.instagram.com/oauth/authorize
 * - Short-lived token: POST https://api.instagram.com/oauth/access_token
 * - Long-lived token (60d): GET https://graph.instagram.com/access_token?grant_type=ig_exchange_token
 * - Refresh token (60d): GET https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token
 * - Send message: POST https://graph.instagram.com/<version>/me/messages
 * - Account profile: GET https://graph.instagram.com/<version>/me?fields=id,username,account_type,profile_picture_url
 *
 * Security invariants:
 * - Never collects IG passwords or reuses OpenWA sockets.
 * - Live Meta HTTP dispatch stays fenced behind ENABLE_INSTAGRAM_LIVE=true.
 * - Tokens are never logged or exposed in errors/responses.
 */
@Injectable()
export class MetaInstagramProviderAdapter implements MessagingProviderAdapter {
  readonly providerName = 'MetaInstagramGraphProvider';

  constructor(private readonly cryptoSvc: InstagramTokenCryptoService) {}

  getGraphVersion(): string {
    const raw = (process.env.META_GRAPH_VERSION || 'v26.0').trim();
    return /^v\d+\.\d+$/.test(raw) ? raw : 'v26.0';
  }

  getMetaConfigStatus() {
    const appId = (process.env.META_INSTAGRAM_APP_ID || process.env.META_APP_ID || '').trim();
    const appSecret = (
      process.env.META_INSTAGRAM_APP_SECRET ||
      process.env.META_APP_SECRET ||
      ''
    ).trim();
    const redirectUri = (process.env.META_INSTAGRAM_REDIRECT_URI || '').trim();
    const verifyToken = (process.env.META_WEBHOOK_VERIFY_TOKEN || '').trim();
    const graphVersion = this.getGraphVersion();
    const liveEnabled = isInstagramLiveEnabled();
    const configuredForOAuth = Boolean(appId && appSecret && redirectUri);
    const configuredForWebhooks = Boolean(appSecret && verifyToken);
    return {
      graphVersion,
      liveEnabled,
      appIdConfigured: Boolean(appId),
      appSecretConfigured: Boolean(appSecret),
      redirectUriConfigured: Boolean(redirectUri),
      webhookVerifyTokenConfigured: Boolean(verifyToken),
      configuredForOAuth,
      configuredForWebhooks,
      redirectUriPreview: redirectUri || null,
    };
  }

  getCapabilities(engine: SupportedWhatsAppEngine = 'MOCK'): ProviderCapabilityReport {
    return {
      provider: this.providerName,
      engine,
      liveEnabled: isInstagramLiveEnabled(),
      supportsSessionLinking: false,
      supportsText: true,
      supportsImage: true,
      supportsDocumentPdf: false, // IG DM API does not support direct arbitrary PDF attachments like WhatsApp
      supportsAudioVoice: true,
      supportsVideo: true,
      supportsQuotedReply: true,
      supportsDeliveryAck: true,
      supportsReadAck: true,
      supportsReceiptReadback: false,
      supportsNativeButtons: false,
      supportsCalling: false,
      instagramSupported: true,
      notes: [
        `Official Instagram API with Instagram Login (pinned Graph ${this.getGraphVersion()}).`,
        'Direct PDF files are unsupported on Instagram DM; FORGE uses verified short-lived portal DocumentAccessRequest links.',
        'All outbound Instagram sends require an active 24h DM window, verified 7d Click-to-Direct ad window, or manual-only HUMAN_AGENT exception.',
      ],
    };
  }

  getInstagramCapabilityMatrix(): InstagramCapabilityMatrix {
    return {
      provider: this.providerName,
      graphVersion: this.getGraphVersion(),
      preferredLoginMode: 'INSTAGRAM_LOGIN',
      secondaryLoginMode: 'FACEBOOK_LOGIN',
      liveEnabled: isInstagramLiveEnabled(),
      requiredPermissions: ['instagram_business_basic', 'instagram_business_manage_messages'],
      supportsText: true,
      supportsImageUrl: true,
      supportsVideoUrl: true,
      supportsAudioUrl: true,
      supportsDocumentPdf: false,
      supportsStoryReplyWebhook: true,
      supportsStoryMentionWebhook: true,
      supportsPostShare: true,
      supportsReactions: true,
      supportsMessageEditWebhook: true,
      supportsReadAckWebhook: true,
      supportsAdReferralAttribution: true,
      supportsBulkColdOutreach: false,
      messagingWindows: {
        standardHours: 24,
        clickToDirectAdDays: 7,
        humanAgentSupportDays: 7,
      },
      notes: [
        'INSTAGRAM_LOGIN uses graph.instagram.com + instagram_business_basic & instagram_business_manage_messages (minimal permissions).',
        'FACEBOOK_LOGIN (Page-linked graph.facebook.com) is separated cleanly and tokens/hosts are never mixed.',
        'Comment-to-DM private replies require separate App Review permission and are explicitly disabled when unauthorized.',
      ],
    };
  }

  normalizeRecipientIdentity(rawAddress: string, channel: SupportedChannelKind) {
    return defaultNormalizeRecipientIdentity(rawAddress, channel);
  }

  buildOAuthAuthorizeUrl(params: {
    state: string;
    codeChallenge: string;
    redirectUri: string;
    loginMode: 'INSTAGRAM_LOGIN' | 'FACEBOOK_LOGIN';
    scopes: string[];
  }): { authorizeUrl: string; missingEnvVars: string[]; simulatedOnly: boolean } {
    const missingEnvVars: string[] = [];
    const appId = (process.env.META_INSTAGRAM_APP_ID || process.env.META_APP_ID || '').trim();
    if (!appId) missingEnvVars.push('META_INSTAGRAM_APP_ID');
    if (!params.redirectUri) missingEnvVars.push('META_INSTAGRAM_REDIRECT_URI');

    const safeClientId = appId || 'UNCONFIGURED_META_APP_ID';
    const baseHost =
      params.loginMode === 'FACEBOOK_LOGIN'
        ? `https://www.facebook.com/${this.getGraphVersion()}/dialog/oauth`
        : 'https://www.instagram.com/oauth/authorize';

    const url = new URL(baseHost);
    url.searchParams.set('client_id', safeClientId);
    url.searchParams.set('redirect_uri', params.redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', params.scopes.join(','));
    url.searchParams.set('state', params.state);
    if (params.loginMode === 'INSTAGRAM_LOGIN') {
      url.searchParams.set('enable_fb_login', '0');
      url.searchParams.set('force_authentication', '1');
      url.searchParams.set('code_challenge', params.codeChallenge);
      url.searchParams.set('code_challenge_method', 'S256');
    }

    return {
      authorizeUrl: url.toString(),
      missingEnvVars,
      simulatedOnly: missingEnvVars.length > 0 || !isInstagramLiveEnabled(),
    };
  }

  async exchangeCodeForLongLivedToken(params: {
    code: string;
    redirectUri: string;
    loginMode: 'INSTAGRAM_LOGIN' | 'FACEBOOK_LOGIN';
    codeVerifier?: string;
  }): Promise<{
    ok: boolean;
    accessToken?: string;
    expiresInSec?: number;
    instagramAccountId?: string;
    username?: string;
    accountType?: string;
    profilePictureUrl?: string;
    grantedScopes?: string[];
    errorDetail?: string;
  }> {
    if (!isInstagramLiveEnabled()) {
      return {
        ok: false,
        errorDetail: 'Live Meta OAuth token exchange is disabled while ENABLE_INSTAGRAM_LIVE=false.',
      };
    }

    if (params.loginMode !== 'INSTAGRAM_LOGIN') {
      return {
        ok: false,
        errorDetail:
          'FACEBOOK_LOGIN requires a separately configured Page-linked Business Portfolio app; Instagram Login is the primary configured flow.',
      };
    }

    const appId = (process.env.META_INSTAGRAM_APP_ID || process.env.META_APP_ID || '').trim();
    const appSecret = (
      process.env.META_INSTAGRAM_APP_SECRET ||
      process.env.META_APP_SECRET ||
      ''
    ).trim();
    if (!appId || !appSecret) {
      return { ok: false, errorDetail: 'META_INSTAGRAM_APP_ID and META_INSTAGRAM_APP_SECRET required.' };
    }

    try {
      const form = new URLSearchParams({
        client_id: appId,
        client_secret: appSecret,
        grant_type: 'authorization_code',
        redirect_uri: params.redirectUri,
        code: params.code,
        ...(params.codeVerifier ? { code_verifier: params.codeVerifier } : {}),
      });

      const shortRes = await fetch('https://api.instagram.com/oauth/access_token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: form.toString(),
      });
      const shortBody = (await shortRes.json()) as {
        access_token?: string;
        user_id?: string | number;
        permissions?: string[];
        error_message?: string;
      };
      if (!shortRes.ok || !shortBody.access_token) {
        return {
          ok: false,
          errorDetail: this.cryptoSvc.redactTokensInText(
            shortBody.error_message || `Short-lived token exchange failed (HTTP ${shortRes.status}).`,
          ),
        };
      }

      const exchangeUrl = new URL('https://graph.instagram.com/access_token');
      exchangeUrl.searchParams.set('grant_type', 'ig_exchange_token');
      exchangeUrl.searchParams.set('client_secret', appSecret);
      exchangeUrl.searchParams.set('access_token', shortBody.access_token);

      const longRes = await fetch(exchangeUrl.toString(), { method: 'GET' });
      const longBody = (await longRes.json()) as {
        access_token?: string;
        expires_in?: number;
        error?: { message?: string };
      };
      const finalToken = longBody.access_token || shortBody.access_token;
      const expiresInSec = longBody.expires_in || 3600;

      const version = this.getGraphVersion();
      const meUrl = new URL(`https://graph.instagram.com/${version}/me`);
      meUrl.searchParams.set('fields', 'id,user_id,username,account_type,profile_picture_url');
      meUrl.searchParams.set('access_token', finalToken);

      const meRes = await fetch(meUrl.toString(), { method: 'GET' });
      const meBody = (await meRes.json()) as {
        id?: string;
        user_id?: string;
        username?: string;
        account_type?: string;
        profile_picture_url?: string;
        error?: { message?: string };
      };
      if (!meRes.ok || (!meBody.user_id && !meBody.id && !shortBody.user_id)) {
        return {
          ok: false,
          errorDetail: this.cryptoSvc.redactTokensInText(
            meBody.error?.message || `Profile fetch failed (HTTP ${meRes.status}).`,
          ),
        };
      }

      const accType = (meBody.account_type || 'BUSINESS').toUpperCase();
      if (!['BUSINESS', 'MEDIA_CREATOR', 'CREATOR'].includes(accType)) {
        return {
          ok: false,
          errorDetail: `Unsupported Instagram account type (${accType}). Professional Business or Creator account required.`,
        };
      }

      return {
        ok: true,
        accessToken: finalToken,
        expiresInSec,
        instagramAccountId: String(meBody.user_id || meBody.id || shortBody.user_id),
        username: meBody.username || undefined,
        accountType: accType === 'MEDIA_CREATOR' ? 'CREATOR' : accType,
        profilePictureUrl: meBody.profile_picture_url || undefined,
        grantedScopes: shortBody.permissions ?? ['instagram_business_basic', 'instagram_business_manage_messages'],
      };
    } catch (err) {
      return {
        ok: false,
        errorDetail: this.cryptoSvc.redactTokensInText(
          err instanceof Error ? err.message : 'Meta OAuth HTTP call failed.',
        ),
      };
    }
  }

  async refreshLongLivedToken(accessToken: string): Promise<{
    ok: boolean;
    accessToken?: string;
    expiresInSec?: number;
    errorDetail?: string;
  }> {
    if (!isInstagramLiveEnabled()) {
      return {
        ok: false,
        errorDetail: 'Live Meta token refresh requires ENABLE_INSTAGRAM_LIVE=true.',
      };
    }
    try {
      const url = new URL('https://graph.instagram.com/refresh_access_token');
      url.searchParams.set('grant_type', 'ig_refresh_token');
      url.searchParams.set('access_token', accessToken);
      const res = await fetch(url.toString(), { method: 'GET' });
      const body = (await res.json()) as {
        access_token?: string;
        expires_in?: number;
        error?: { message?: string };
      };
      if (!res.ok || !body.access_token) {
        return {
          ok: false,
          errorDetail: this.cryptoSvc.redactTokensInText(
            body.error?.message || `Meta token refresh failed (HTTP ${res.status}).`,
          ),
        };
      }
      return { ok: true, accessToken: body.access_token, expiresInSec: body.expires_in ?? 5184000 };
    } catch (err) {
      return {
        ok: false,
        errorDetail: this.cryptoSvc.redactTokensInText(
          err instanceof Error ? err.message : 'Meta token refresh error.',
        ),
      };
    }
  }

  async sendMessage(req: OutboundMessageRequest): Promise<OutboundDispatchResult> {
    if (req.messagingPaused) {
      return {
        accepted: false,
        deliveryState: 'BLOCKED_PAUSED',
        normalizedMessageState: 'SUPPRESSED',
        detail: 'Instagram dispatch paused by emergency or channel pause control.',
      };
    }
    if (req.isOptedOut) {
      return {
        accepted: false,
        deliveryState: 'BLOCKED_OPTOUT',
        normalizedMessageState: 'SUPPRESSED',
        detail: 'Recipient opted out; Instagram outbound dispatch refused.',
      };
    }
    if (!req.hasExplicitConsent) {
      return {
        accepted: false,
        deliveryState: 'BLOCKED_CONSENT',
        normalizedMessageState: 'SUPPRESSED',
        detail: 'Missing channel communication consent for Instagram recipient.',
      };
    }
    if (req.messageKind === 'DOCUMENT') {
      return {
        accepted: false,
        deliveryState: 'BLOCKED_UNSUPPORTED_CAPABILITY',
        normalizedMessageState: 'FAILED',
        httpStatus: 501,
        detail:
          'Instagram DM API does not support direct PDF uploads. Use FORGE Protected Document Access links.',
      };
    }

    // Simulator path for dev/test without Meta credentials
    if (req.providerMode === 'INSTAGRAM_SIMULATOR' || !isInstagramLiveEnabled()) {
      if (req.providerMode === 'META_GRAPH' && !isInstagramLiveEnabled()) {
        return {
          accepted: false,
          deliveryState: 'BLOCKED_LIVE_DISABLED',
          normalizedMessageState: 'SUPPRESSED',
          httpStatus: 403,
          detail: 'Live Meta Instagram sending is disabled while ENABLE_INSTAGRAM_LIVE=false.',
        };
      }
      if (req.simulateOutcome === 'TIMEOUT') {
        return {
          accepted: false,
          deliveryState: 'UNKNOWN_OUTCOME',
          normalizedMessageState: 'UNKNOWN',
          httpStatus: 504,
          detail: 'Simulated Instagram Graph API timeout — quarantined for reconciliation.',
        };
      }
      if (req.simulateOutcome === 'RATE_LIMIT') {
        return {
          accepted: false,
          deliveryState: 'RATE_LIMITED',
          normalizedMessageState: 'FAILED',
          httpStatus: 429,
          detail: 'Simulated Meta rate limit (code 613 / 80002). Retry with exponential backoff.',
        };
      }
      if (req.simulateOutcome === 'TOKEN_EXPIRED' || req.simulateOutcome === 'PERMISSION_REVOKED') {
        return {
          accepted: false,
          deliveryState: 'BLOCKED_TOKEN_INVALID',
          normalizedMessageState: 'FAILED',
          httpStatus: 401,
          detail:
            req.simulateOutcome === 'PERMISSION_REVOKED'
              ? 'Simulated Meta OAuth permission revocation — reauthorization required.'
              : 'Simulated Meta OAuth token expired (code 190) — refresh/reauthorize required.',
        };
      }
      if (req.simulateOutcome === 'WINDOW_EXPIRED') {
        return {
          accepted: false,
          deliveryState: 'BLOCKED_WINDOW_EXPIRED',
          normalizedMessageState: 'FAILED',
          httpStatus: 400,
          detail: 'Simulated Meta messaging window error (code 2018278).',
        };
      }
      if (req.simulateOutcome === 'ERROR') {
        return {
          accepted: false,
          deliveryState: 'FAILED',
          normalizedMessageState: 'FAILED',
          httpStatus: 502,
          detail: 'Simulated Instagram Graph API failure.',
        };
      }

      const simId = `igmid.sim.${crypto.createHash('sha1').update(req.idempotencyKey).digest('hex').slice(0, 14)}`;
      return {
        accepted: true,
        deliveryState: 'MOCK_DELIVERED',
        normalizedMessageState: 'PROVIDER_ACCEPTED',
        externalMessageId: simId,
        resolvedChatId: req.recipientAddress,
        httpStatus: 200,
        detail: `Simulated Instagram DM queued cleanly (${req.policyTag ?? 'STANDARD'}).`,
      };
    }

    if (!req.accessTokenPlaintext) {
      return {
        accepted: false,
        deliveryState: 'BLOCKED_TOKEN_INVALID',
        normalizedMessageState: 'FAILED',
        httpStatus: 401,
        detail: 'Missing decrypted Meta OAuth token for channel account.',
      };
    }
    if (req.loginMode && req.loginMode !== 'INSTAGRAM_LOGIN') {
      return {
        accepted: false,
        deliveryState: 'BLOCKED_UNSUPPORTED_CAPABILITY',
        normalizedMessageState: 'FAILED',
        httpStatus: 400,
        detail: `Login mode ${req.loginMode} cannot call graph.instagram.com directly.`,
      };
    }

    const version = this.getGraphVersion();
    const messagePayload: Record<string, unknown> =
      req.messageKind === 'IMAGE' || req.messageKind === 'VIDEO' || req.messageKind === 'AUDIO'
        ? req.mediaUrl
          ? {
              attachment: {
                type: req.messageKind.toLowerCase(),
                payload: { url: req.mediaUrl },
              },
            }
          : { text: req.bodyText }
        : { text: req.bodyText };

    const body: Record<string, unknown> = {
      recipient: { id: req.recipientAddress },
      message: messagePayload,
      ...(req.quotedProviderMessageId ? { reply_to: { mid: req.quotedProviderMessageId } } : {}),
      ...(req.policyTag === 'HUMAN_AGENT' ? { messaging_type: 'MESSAGE_TAG', tag: 'HUMAN_AGENT' } : {}),
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await fetch(`https://graph.instagram.com/${version}/me/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${req.accessTokenPlaintext}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const json = (await res.json().catch(() => ({}))) as {
        message_id?: string;
        recipient_id?: string;
        error?: { code?: number; error_subcode?: number; message?: string };
      };
      clearTimeout(timer);

      if (res.ok && json.message_id) {
        return {
          accepted: true,
          deliveryState: 'PROVIDER_ACCEPTED',
          normalizedMessageState: 'PROVIDER_ACCEPTED',
          externalMessageId: json.message_id,
          resolvedChatId: json.recipient_id || req.recipientAddress,
          httpStatus: res.status,
          detail: `Instagram Graph API ${version} accepted outbound DM.`,
        };
      }

      const code = json.error?.code;
      const errMsg = this.cryptoSvc.redactTokensInText(
        json.error?.message || `Instagram API HTTP ${res.status}`,
      );
      if (code === 190 || res.status === 401 || res.status === 403) {
        return {
          accepted: false,
          deliveryState: 'BLOCKED_TOKEN_INVALID',
          normalizedMessageState: 'FAILED',
          httpStatus: res.status,
          detail: `Meta authorization error (${code ?? res.status}): ${errMsg}`,
        };
      }
      if (res.status === 429 || code === 613 || code === 80002 || code === 2534040) {
        return {
          accepted: false,
          deliveryState: 'RATE_LIMITED',
          normalizedMessageState: 'FAILED',
          httpStatus: 429,
          detail: `Meta Messaging rate limit (${code ?? 429}): ${errMsg}`,
        };
      }
      if (code === 10 || json.error?.error_subcode === 2018278) {
        return {
          accepted: false,
          deliveryState: 'BLOCKED_WINDOW_EXPIRED',
          normalizedMessageState: 'FAILED',
          httpStatus: 400,
          detail: `Meta messaging window violation: ${errMsg}`,
        };
      }
      return {
        accepted: false,
        deliveryState: 'FAILED',
        normalizedMessageState: 'FAILED',
        httpStatus: res.status,
        detail: errMsg,
      };
    } catch (err) {
      clearTimeout(timer);
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      return {
        accepted: false,
        deliveryState: isTimeout ? 'UNKNOWN_OUTCOME' : 'FAILED',
        normalizedMessageState: isTimeout ? 'UNKNOWN' : 'FAILED',
        httpStatus: isTimeout ? 504 : 502,
        detail: this.cryptoSvc.redactTokensInText(
          isTimeout
            ? 'Instagram Graph API timeout — unknown outcome pending reconciliation.'
            : err instanceof Error
              ? err.message
              : 'Network failure dispatching Instagram message.',
        ),
      };
    }
  }

  isSafeMetaCdnUrl(rawUrl: string): boolean {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:') return false;
      return ALLOWED_META_CDN_HOST_PATTERN.test(parsed.hostname);
    } catch {
      return false;
    }
  }

  redactCdnUrl(rawUrl: string): string {
    try {
      const parsed = new URL(rawUrl);
      return `${parsed.origin}${parsed.pathname}`;
    } catch {
      return '[redacted-url]';
    }
  }

  /**
   * Normalizes genuine Meta Webhook payloads (`object === "instagram"`) and simulator events
   * into FORGE's provider-independent envelope.
   */
  normalizeWebhookPayload(payload: Record<string, unknown>): InstagramNormalizedEvent[] {
    const out: InstagramNormalizedEvent[] = [];
    const entries = Array.isArray(payload.entry)
      ? (payload.entry as Array<Record<string, unknown>>)
      : [];

    for (const entry of entries) {
      const igAccountId = String(entry.id || '').trim();
      const entryTime = typeof entry.time === 'number' ? new Date(entry.time) : new Date();

      const messagingList = Array.isArray(entry.messaging)
        ? (entry.messaging as Array<Record<string, unknown>>)
        : [];
      for (const item of messagingList) {
        const sender = (item.sender as Record<string, unknown> | undefined) ?? {};
        const recipient = (item.recipient as Record<string, unknown> | undefined) ?? {};
        const senderId = sender.id ? String(sender.id) : null;
        const recipientId = recipient.id ? String(recipient.id) : null;
        const ts = typeof item.timestamp === 'number' ? new Date(item.timestamp) : entryTime;
        const rawRedacted = this.redactPayload(item);

        // 1. Reaction
        if (item.reaction && typeof item.reaction === 'object') {
          const r = item.reaction as Record<string, unknown>;
          const mid = String(r.mid || `react-${ts.getTime()}`);
          out.push({
            eventKind: 'MESSAGE_REACTION',
            providerEventId: `ig_react_${mid}_${String(r.action || 'react')}_${ts.getTime()}`,
            providerMessageId: mid,
            instagramAccountId: igAccountId,
            senderScopedId: senderId,
            recipientScopedId: recipientId,
            threadId: senderId === igAccountId ? recipientId : senderId,
            bodyText: `${String(r.reaction || r.emoji || '👍')}`,
            messageType: 'reaction',
            quotedProviderMessageId: mid,
            reactionEmoji: r.reaction ? String(r.reaction) : r.emoji ? String(r.emoji) : null,
            reactionAction: r.action ? String(r.action) : 'react',
            reactionTargetMid: mid,
            mediaUrls: [],
            timestamp: ts,
            rawRedacted,
          });
          continue;
        }

        // 2. Message Edit
        if (item.message_edit && typeof item.message_edit === 'object') {
          const e = item.message_edit as Record<string, unknown>;
          const mid = String(e.mid || '');
          out.push({
            eventKind: 'MESSAGE_EDIT',
            providerEventId: `ig_edit_${mid}_${String(e.num_edit ?? ts.getTime())}`,
            providerMessageId: mid || null,
            instagramAccountId: igAccountId,
            senderScopedId: senderId,
            recipientScopedId: recipientId,
            threadId: senderId === igAccountId ? recipientId : senderId,
            bodyText: String(e.text || ''),
            messageType: 'edit',
            quotedProviderMessageId: mid || null,
            reactionEmoji: null,
            reactionAction: null,
            reactionTargetMid: null,
            mediaUrls: [],
            timestamp: ts,
            rawRedacted,
          });
          continue;
        }

        // 3. Read receipt
        if (item.read && typeof item.read === 'object') {
          const rd = item.read as Record<string, unknown>;
          const watermark = Number(rd.watermark || ts.getTime());
          const mid = rd.mid ? String(rd.mid) : null;
          out.push({
            eventKind: 'MESSAGE_READ',
            providerEventId: `ig_read_${senderId || 'u'}_${mid || watermark}`,
            providerMessageId: mid,
            instagramAccountId: igAccountId,
            senderScopedId: senderId,
            recipientScopedId: recipientId,
            threadId: senderId === igAccountId ? recipientId : senderId,
            bodyText: '',
            messageType: 'read',
            quotedProviderMessageId: null,
            reactionEmoji: null,
            reactionAction: null,
            reactionTargetMid: null,
            mediaUrls: [],
            timestamp: new Date(watermark),
            rawRedacted,
          });
          continue;
        }

        // 4. Referral-only event
        if (item.referral && !item.message && typeof item.referral === 'object') {
          const refObj = item.referral as Record<string, unknown>;
          const refMeta = this.parseReferralObject(refObj, 'REF_LINK');
          out.push({
            eventKind: 'REFERRAL',
            providerEventId: `ig_ref_${senderId || 'u'}_${ts.getTime()}_${crypto.createHash('sha1').update(JSON.stringify(refObj)).digest('hex').slice(0, 8)}`,
            providerMessageId: null,
            instagramAccountId: igAccountId,
            senderScopedId: senderId,
            recipientScopedId: recipientId,
            threadId: senderId,
            bodyText: `[Instagram Referral: ${refMeta.sourceType}${refMeta.adId ? ` • Ad ${refMeta.adId}` : ''}]`,
            messageType: 'referral',
            quotedProviderMessageId: null,
            reactionEmoji: null,
            reactionAction: null,
            reactionTargetMid: null,
            mediaUrls: [],
            referral: refMeta,
            timestamp: ts,
            rawRedacted,
          });
          continue;
        }

        // 5. Postback
        if (item.postback && typeof item.postback === 'object') {
          const pb = item.postback as Record<string, unknown>;
          const mid = pb.mid ? String(pb.mid) : `pb_${senderId}_${ts.getTime()}`;
          const refMeta =
            pb.referral && typeof pb.referral === 'object'
              ? this.parseReferralObject(pb.referral as Record<string, unknown>, 'ICEBREAKER')
              : null;
          out.push({
            eventKind: 'POSTBACK',
            providerEventId: mid,
            providerMessageId: mid,
            instagramAccountId: igAccountId,
            senderScopedId: senderId,
            recipientScopedId: recipientId,
            threadId: senderId,
            bodyText: String(pb.title || pb.payload || '[Postback]'),
            messageType: 'postback',
            quotedProviderMessageId: null,
            reactionEmoji: null,
            reactionAction: null,
            reactionTargetMid: null,
            mediaUrls: [],
            referral: refMeta,
            timestamp: ts,
            rawRedacted,
          });
          continue;
        }

        // 6. Standard Message / Echo / Story Reply / Story Mention / Shared Post
        if (item.message && typeof item.message === 'object') {
          const m = item.message as Record<string, unknown>;
          const isEcho = m.is_echo === true;
          const mid = String(m.mid || `ig_${senderId || 'u'}_${ts.getTime()}`);
          const replyTo = m.reply_to as Record<string, unknown> | undefined;
          const quotedMid = replyTo?.mid ? String(replyTo.mid) : null;
          const story = replyTo?.story as Record<string, unknown> | undefined;

          const attachments = Array.isArray(m.attachments)
            ? (m.attachments as Array<Record<string, unknown>>)
            : [];
          const mediaUrls: Array<{ type: string; urlRedacted: string; safeCdnHost: boolean }> = [];
          let hasStoryMention = false;
          let hasPostShare = false;
          for (const a of attachments) {
            const atype = String(a.type || 'image').toLowerCase();
            if (atype === 'story_mention') hasStoryMention = true;
            if (atype === 'ig_post' || atype === 'share' || atype === 'reel') hasPostShare = true;
            const apayload = a.payload as Record<string, unknown> | undefined;
            const rawUrl = apayload?.url ? String(apayload.url) : '';
            if (rawUrl) {
              mediaUrls.push({
                type: atype,
                urlRedacted: this.redactCdnUrl(rawUrl),
                safeCdnHost: this.isSafeMetaCdnUrl(rawUrl),
              });
            }
          }

          let referral: InstagramNormalizedEvent['referral'] = null;
          let eventKind: InstagramNormalizedEvent['eventKind'] = isEcho
            ? 'MESSAGE_ECHO'
            : 'MESSAGE_RECEIVED';
          if (!isEcho && m.referral && typeof m.referral === 'object') {
            referral = this.parseReferralObject(m.referral as Record<string, unknown>, 'ORGANIC_DM');
          } else if (!isEcho && story) {
            eventKind = 'STORY_REPLY';
            referral = {
              sourceType: 'STORY_REPLY',
              mediaUrlRedacted: story.url ? this.redactCdnUrl(String(story.url)) : undefined,
              isAdExtended7d: false,
            };
          } else if (!isEcho && hasStoryMention) {
            eventKind = 'STORY_MENTION';
            referral = {
              sourceType: 'STORY_MENTION',
              mediaUrlRedacted: mediaUrls[0]?.urlRedacted,
              isAdExtended7d: false,
            };
          } else if (!isEcho && hasPostShare) {
            eventKind = 'POST_SHARE';
            referral = {
              sourceType: 'POST_SHARE',
              mediaUrlRedacted: mediaUrls[0]?.urlRedacted,
              isAdExtended7d: false,
            };
          }

          const messageType = hasStoryMention
            ? 'story_mention'
            : story
              ? 'story_reply'
              : hasPostShare
                ? 'post_share'
                : attachments[0]?.type
                  ? String(attachments[0].type)
                  : 'text';

          out.push({
            eventKind,
            providerEventId: mid,
            providerMessageId: mid,
            instagramAccountId: igAccountId,
            senderScopedId: senderId,
            senderUsername: sender.username ? String(sender.username) : undefined,
            senderDisplayName: sender.name ? String(sender.name) : undefined,
            recipientScopedId: recipientId,
            threadId: isEcho ? recipientId : senderId,
            bodyText: String(
              m.text ||
                (story
                  ? '[Instagram Story Reply]'
                  : hasStoryMention
                    ? '[Instagram Story Mention]'
                    : hasPostShare
                      ? '[Instagram Shared Post]'
                      : mediaUrls[0]
                        ? `[${messageType}]`
                        : ''),
            ),
            messageType,
            quotedProviderMessageId: quotedMid,
            reactionEmoji: null,
            reactionAction: null,
            reactionTargetMid: null,
            mediaUrls,
            referral,
            timestamp: ts,
            rawRedacted,
          });
          continue;
        }

        out.push({
          eventKind: 'UNKNOWN',
          providerEventId: `ig_unk_${igAccountId}_${ts.getTime()}`,
          providerMessageId: null,
          instagramAccountId: igAccountId,
          senderScopedId: senderId,
          recipientScopedId: recipientId,
          threadId: senderId,
          bodyText: '',
          messageType: 'unknown',
          quotedProviderMessageId: null,
          reactionEmoji: null,
          reactionAction: null,
          reactionTargetMid: null,
          mediaUrls: [],
          timestamp: ts,
          rawRedacted,
        });
      }
    }

    return out;
  }

  private parseReferralObject(
    refObj: Record<string, unknown>,
    fallbackSource: 'ORGANIC_DM' | 'ICEBREAKER' | 'REF_LINK',
  ): NonNullable<InstagramNormalizedEvent['referral']> {
    const adsCtx = refObj.ads_context_data as Record<string, unknown> | undefined;
    const rawSource = String(refObj.source || '').toUpperCase();
    const isAd =
      rawSource === 'ADS' ||
      Boolean(adsCtx?.ad_id) ||
      Boolean(refObj.ad_id);
    return {
      sourceType: isAd ? 'CLICK_TO_IG_AD' : fallbackSource,
      adId: adsCtx?.ad_id ? String(adsCtx.ad_id) : refObj.ad_id ? String(refObj.ad_id) : undefined,
      adTitle: adsCtx?.ad_title ? String(adsCtx.ad_title) : undefined,
      campaignId: refObj.campaign_id ? String(refObj.campaign_id) : undefined,
      flowId: refObj.flow_id ? String(refObj.flow_id) : undefined,
      refParam: refObj.ref ? String(refObj.ref) : undefined,
      mediaUrlRedacted: adsCtx?.photo_url ? this.redactCdnUrl(String(adsCtx.photo_url)) : undefined,
      isAdExtended7d: isAd,
    };
  }

  private redactPayload(obj: Record<string, unknown>): Record<string, unknown> {
    const raw = JSON.stringify(obj);
    return JSON.parse(this.cryptoSvc.redactTokensInText(raw)) as Record<string, unknown>;
  }
}
