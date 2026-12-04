import { Injectable } from '@nestjs/common';
import { isInstagramLiveEnabled } from '../../auth/auth.constants';
import {
  defaultNormalizeRecipientIdentity,
  MessagingProviderAdapter,
  OutboundDispatchResult,
  OutboundMessageRequest,
  ProviderCapabilityReport,
  SupportedChannelKind,
  SupportedWhatsAppEngine,
} from './messaging-provider.port';

/**
 * Isolated Phase 7 boundary stub for Official Meta Instagram Messaging API.
 * Strictly keeps Instagram disconnected during Phase 6 (`ENABLE_INSTAGRAM_LIVE=false`).
 */
@Injectable()
export class FutureInstagramProviderStub implements MessagingProviderAdapter {
  readonly providerName = 'FutureInstagramMetaProvider';

  getCapabilities(engine: SupportedWhatsAppEngine): ProviderCapabilityReport {
    return {
      provider: this.providerName,
      engine,
      liveEnabled: isInstagramLiveEnabled(),
      supportsSessionLinking: false,
      supportsText: false,
      supportsImage: false,
      supportsDocumentPdf: false,
      supportsAudioVoice: false,
      supportsVideo: false,
      supportsQuotedReply: false,
      supportsDeliveryAck: false,
      supportsReadAck: false,
      supportsReceiptReadback: false,
      supportsNativeButtons: false,
      supportsCalling: false,
      instagramSupported: false,
      notes: [
        'Instagram Graph API business inbox is reserved strictly for Phase 7.',
        'Shared Business Inbox data contracts are prepared cleanly; live IG transport remains disabled.',
      ],
    };
  }

  normalizeRecipientIdentity(rawAddress: string, channel: SupportedChannelKind) {
    return defaultNormalizeRecipientIdentity(rawAddress, channel);
  }

  async sendMessage(
    _req: OutboundMessageRequest,
  ): Promise<OutboundDispatchResult> {
    return {
      accepted: false,
      deliveryState: 'BLOCKED_LIVE_DISABLED',
      normalizedMessageState: 'SUPPRESSED',
      detail: 'Instagram live messaging belongs to Phase 7 and is disabled in Phase 6.',
    };
  }
}
