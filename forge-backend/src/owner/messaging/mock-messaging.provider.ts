import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';
import {
  MessagingProviderAdapter,
  OutboundDispatchResult,
  OutboundMessageRequest,
  ProviderCapabilityReport,
  SupportedWhatsAppEngine,
} from './messaging-provider.port';

@Injectable()
export class MockMessagingProvider implements MessagingProviderAdapter {
  readonly providerName = 'MockMessagingProvider';

  getCapabilities(engine: SupportedWhatsAppEngine): ProviderCapabilityReport {
    return {
      provider: this.providerName,
      engine,
      liveEnabled: false,
      supportsText: true,
      supportsImage: true,
      supportsDocumentPdf: true,
      supportsQuotedReply: true,
      supportsNativeButtons: false,
      instagramSupported: false,
      notes: [
        'Phase 1 mock contract active. Live WhatsApp and Instagram sends remain disabled until Phase 6.',
        'Enforces consent, opt-out suppression, emergency pause, and idempotency semantics in simulation.',
      ],
    };
  }

  async sendMessage(
    req: OutboundMessageRequest,
  ): Promise<OutboundDispatchResult> {
    if (req.messagingPaused) {
      return {
        accepted: false,
        deliveryState: 'BLOCKED_PAUSED',
        detail: 'Emergency messaging pause is active for this branch.',
      };
    }
    if (req.isOptedOut) {
      return {
        accepted: false,
        deliveryState: 'BLOCKED_OPTOUT',
        detail: 'Recipient has opted out; outbound blocked cleanly.',
      };
    }
    if (!req.hasExplicitConsent) {
      return {
        accepted: false,
        deliveryState: 'BLOCKED_CONSENT',
        detail: 'Explicit recipient consent is required before automated messaging.',
      };
    }

    const digest = crypto
      .createHash('sha256')
      .update(`${req.branchId}:${req.idempotencyKey}`)
      .digest('hex')
      .slice(0, 12);

    return {
      accepted: true,
      deliveryState: 'MOCK_DELIVERED',
      externalMessageId: `mock_${digest}`,
      detail: 'Simulated dispatch succeeded via Phase 1 MockMessagingProvider (zero external network call).',
    };
  }
}
