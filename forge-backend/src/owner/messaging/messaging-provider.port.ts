import * as crypto from 'crypto';
import { parseChannelSenderIdentity } from '../crm/crm.helpers';

export type SupportedChannelKind =
  | 'WHATSAPP_OPENWA'
  | 'WHATSAPP_MOCK'
  | 'INSTAGRAM_META';
export type SupportedWhatsAppEngine = 'WWJS' | 'BAILEYS' | 'MOCK';

export interface OutboundMessageRequest {
  organizationId: string;
  branchId: string;
  channel: SupportedChannelKind;
  providerMode?: string;
  channelAccountId?: string;
  providerSessionId?: string;
  externalAccountId?: string;
  recipientAddress: string;
  messageKind?: 'TEXT' | 'IMAGE' | 'DOCUMENT' | 'AUDIO' | 'VIDEO';
  bodyText: string;
  caption?: string;
  mediaBase64?: string;
  mediaUrl?: string;
  mediaMimeType?: string;
  filename?: string;
  quotedProviderMessageId?: string;
  policyTag?: 'STANDARD' | 'AD_EXTENDED_7D' | 'HUMAN_AGENT';
  accessTokenPlaintext?: string;
  loginMode?: string;
  idempotencyKey: string;
  hasExplicitConsent: boolean;
  isOptedOut: boolean;
  messagingPaused: boolean;
  simulateOutcome?: 'NORMAL' | 'TIMEOUT' | 'ERROR' | 'RATE_LIMIT' | 'TOKEN_EXPIRED' | 'WINDOW_EXPIRED' | 'PERMISSION_REVOKED';
}

export interface ProviderCapabilityReport {
  provider: string;
  engine: SupportedWhatsAppEngine;
  liveEnabled: boolean;
  supportsSessionLinking: boolean;
  supportsText: boolean;
  supportsImage: boolean;
  supportsDocumentPdf: boolean;
  supportsAudioVoice: boolean;
  supportsVideo: boolean;
  supportsQuotedReply: boolean;
  supportsDeliveryAck: boolean;
  supportsReadAck: boolean;
  supportsReceiptReadback: boolean;
  supportsNativeButtons: boolean;
  supportsCalling: boolean;
  instagramSupported: boolean;
  notes: string[];
}

export interface OutboundDispatchResult {
  accepted: boolean;
  deliveryState:
    | 'MOCK_DELIVERED'
    | 'PROVIDER_ACCEPTED'
    | 'SENT'
    | 'DELIVERED'
    | 'FAILED'
    | 'BLOCKED_LIVE_DISABLED'
    | 'BLOCKED_PAUSED'
    | 'BLOCKED_CONSENT'
    | 'BLOCKED_OPTOUT'
    | 'BLOCKED_WINDOW_EXPIRED'
    | 'BLOCKED_UNSUPPORTED_CAPABILITY'
    | 'BLOCKED_TOKEN_INVALID'
    | 'RATE_LIMITED'
    | 'UNKNOWN_OUTCOME';
  normalizedMessageState?:
    | 'PROVIDER_ACCEPTED'
    | 'SENT'
    | 'DELIVERED'
    | 'FAILED'
    | 'SUPPRESSED'
    | 'UNKNOWN';
  externalMessageId?: string;
  resolvedChatId?: string;
  httpStatus?: number;
  detail: string;
}

export interface GatewayHealthReport {
  reachable: boolean;
  baseUrlConfigured: boolean;
  status: 'UP' | 'DOWN' | 'UNCONFIGURED';
  readinessOk: boolean;
  version?: string;
  latencyMs: number;
  detail: string;
}

export interface ProviderSessionResult {
  ok: boolean;
  sessionId?: string;
  providerState: string;
  phone?: string | null;
  pushName?: string | null;
  engineLoaded?: boolean;
  restriction?: Record<string, unknown> | null;
  lastError?: string | null;
  httpStatus?: number;
  detail: string;
}

export interface ProviderQrResult {
  available: boolean;
  qrPayload?: string | null;
  qrFormat?: 'DATA_URL' | 'RAW' | 'MOCK_EPHEMERAL';
  detail: string;
}

export interface NormalizedInboundProviderPayload {
  provider: string;
  eventType: string;
  providerEventId: string;
  providerMessageId: string | null;
  providerSessionId: string | null;
  senderRawId: string | null;
  chatId: string | null;
  senderDisplayName: string | null;
  messageType: string;
  bodyText: string;
  quotedMessageId: string | null;
  ackLevel: number | null;
  ackStatus: string | null;
  hasMedia: boolean;
  timestamp: Date;
  fromMe: boolean;
  isGroup: boolean;
  isStatusBroadcast: boolean;
  rawRedacted: Record<string, unknown>;
}

export interface MessagingProviderAdapter {
  readonly providerName: string;
  getCapabilities(engine: SupportedWhatsAppEngine): ProviderCapabilityReport;
  normalizeRecipientIdentity(
    rawAddress: string,
    channel: SupportedChannelKind,
  ): {
    chatId: string | null;
    normalizedPhone: string | null;
    normalizedE164: string | null;
    senderLid: string | null;
    isGroup: boolean;
    valid: boolean;
    reason?: string;
  };
  sendMessage(req: OutboundMessageRequest): Promise<OutboundDispatchResult>;
  probeHealth?(): Promise<GatewayHealthReport>;
  createSession?(params: {
    name: string;
    webhookUrl?: string;
    webhookSecret?: string;
  }): Promise<ProviderSessionResult>;
  startSession?(sessionId: string): Promise<ProviderSessionResult>;
  getSessionStatus?(sessionId: string): Promise<ProviderSessionResult>;
  getSessionQr?(sessionId: string): Promise<ProviderQrResult>;
  stopSession?(sessionId: string): Promise<ProviderSessionResult>;
  logoutSession?(sessionId: string): Promise<ProviderSessionResult>;
  checkMessageStatus?(params: {
    sessionId: string;
    chatId: string;
    messageId: string;
    engine: SupportedWhatsAppEngine;
  }): Promise<{
    supported: boolean;
    status?: string;
    detail: string;
  }>;
  verifyIncomingWebhook?(
    rawBody: string | Buffer,
    signatureHeader: string | undefined,
    secret: string,
  ): boolean;
  normalizeInboundEvent?(
    eventHeader: string | undefined,
    payload: Record<string, unknown>,
  ): NormalizedInboundProviderPayload;
}

/**
 * Shared WhatsApp / Mock recipient normalizer keeping `@lid` & `@g.us` distinct from E.164 phone numbers.
 */
export function defaultNormalizeRecipientIdentity(
  rawAddress: string,
  channel: SupportedChannelKind,
) {
  const trimmed = (rawAddress || '').trim();
  if (!trimmed) {
    return {
      chatId: null,
      normalizedPhone: null,
      normalizedE164: null,
      senderLid: null,
      isGroup: false,
      valid: false,
      reason: 'Recipient identifier is empty.',
    };
  }
  if (channel === 'INSTAGRAM_META') {
    return {
      chatId: trimmed.replace(/^@/, '').toLowerCase(),
      normalizedPhone: null,
      normalizedE164: null,
      senderLid: null,
      isGroup: false,
      valid: trimmed.replace(/^@/, '').length >= 2,
    };
  }
  const parsed = parseChannelSenderIdentity(
    channel === 'WHATSAPP_OPENWA' ? 'WHATSAPP_OPENWA' : 'WHATSAPP_MOCK',
    trimmed,
  );
  if (parsed.senderLid) {
    return {
      chatId: parsed.senderLid,
      normalizedPhone: null,
      normalizedE164: null,
      senderLid: parsed.senderLid,
      isGroup: false,
      valid: true,
    };
  }
  if (parsed.isGroup) {
    return {
      chatId: trimmed,
      normalizedPhone: null,
      normalizedE164: null,
      senderLid: null,
      isGroup: true,
      valid: /^[^\s@]+@g\.us$/i.test(trimmed),
    };
  }
  if (parsed.normalizedPhone && parsed.normalizedPhone.length >= 7) {
    const bareDigits = parsed.normalizedE164
      ? parsed.normalizedE164.replace(/^\+/, '')
      : parsed.normalizedPhone;
    return {
      chatId: `${bareDigits}@c.us`,
      normalizedPhone: parsed.normalizedPhone,
      normalizedE164: parsed.normalizedE164,
      senderLid: null,
      isGroup: false,
      valid: true,
    };
  }
  return {
    chatId: null,
    normalizedPhone: null,
    normalizedE164: null,
    senderLid: null,
    isGroup: false,
    valid: false,
    reason: 'Invalid WhatsApp phone digits or JID.',
  };
}

/**
 * Constant-time HMAC-SHA256 webhook signature verifier matching OpenWA
 * (`OpenWA copy/src/modules/webhook/utils/deliver-once.ts`: `X-OpenWA-Signature: sha256=<hex>`).
 */
export function verifyOpenWaWebhookSignature(
  rawBody: string | Buffer,
  secret: string,
  signatureHeader: string | undefined,
): boolean {
  if (!secret || !signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');
  const providedHex = signatureHeader.slice('sha256='.length).trim().toLowerCase();
  if (expectedHex.length !== providedHex.length) {
    return false;
  }
  return crypto.timingSafeEqual(
    Buffer.from(expectedHex, 'utf8'),
    Buffer.from(providedHex, 'utf8'),
  );
}
