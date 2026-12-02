import * as crypto from 'crypto';

export type SupportedChannelKind = 'WHATSAPP_OPENWA' | 'INSTAGRAM_META';
export type SupportedWhatsAppEngine = 'WWJS' | 'BAILEYS' | 'MOCK';

export interface OutboundMessageRequest {
  organizationId: string;
  branchId: string;
  channel: SupportedChannelKind;
  recipientAddress: string;
  bodyText: string;
  idempotencyKey: string;
  hasExplicitConsent: boolean;
  isOptedOut: boolean;
  messagingPaused: boolean;
}

export interface ProviderCapabilityReport {
  provider: string;
  engine: SupportedWhatsAppEngine;
  liveEnabled: boolean;
  supportsText: boolean;
  supportsImage: boolean;
  supportsDocumentPdf: boolean;
  supportsQuotedReply: boolean;
  supportsNativeButtons: boolean;
  instagramSupported: boolean;
  notes: string[];
}

export interface OutboundDispatchResult {
  accepted: boolean;
  deliveryState:
    | 'MOCK_DELIVERED'
    | 'BLOCKED_LIVE_DISABLED'
    | 'BLOCKED_PAUSED'
    | 'BLOCKED_CONSENT'
    | 'BLOCKED_OPTOUT'
    | 'UNKNOWN_OUTCOME';
  externalMessageId?: string;
  detail: string;
}

export interface MessagingProviderAdapter {
  readonly providerName: string;
  getCapabilities(engine: SupportedWhatsAppEngine): ProviderCapabilityReport;
  sendMessage(req: OutboundMessageRequest): Promise<OutboundDispatchResult>;
}

/**
 * Constant-time HMAC-SHA256 webhook signature verifier matching OpenWA
 * (`X-OpenWA-Signature: sha256=<hex>`).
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
  const providedHex = signatureHeader.slice('sha256='.length).trim();
  if (expectedHex.length !== providedHex.length) {
    return false;
  }
  return crypto.timingSafeEqual(
    Buffer.from(expectedHex, 'utf8'),
    Buffer.from(providedHex, 'utf8'),
  );
}
