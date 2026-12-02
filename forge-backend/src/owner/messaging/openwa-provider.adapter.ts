import { Injectable } from '@nestjs/common';
import { isOpenWaLiveEnabled } from '../../auth/auth.constants';
import {
  MessagingProviderAdapter,
  OutboundDispatchResult,
  OutboundMessageRequest,
  ProviderCapabilityReport,
  SupportedWhatsAppEngine,
} from './messaging-provider.port';

/**
 * Isolated OpenWA (v0.34.0, MIT) adapter boundary.
 * Phase 1 keeps live network dispatch strictly disabled behind ENABLE_OPENWA_LIVE=false.
 * Does NOT make any claim of guaranteed delivery or zero restriction risk.
 */
@Injectable()
export class OpenWaProviderAdapter implements MessagingProviderAdapter {
  readonly providerName = 'OpenWaHttpProvider';

  getCapabilities(engine: SupportedWhatsAppEngine): ProviderCapabilityReport {
    const wwjsSelected = engine === 'WWJS';
    return {
      provider: this.providerName,
      engine,
      liveEnabled: isOpenWaLiveEnabled(),
      supportsText: true,
      supportsImage: true,
      supportsDocumentPdf: true,
      supportsQuotedReply: true,
      supportsNativeButtons: false, // Disabled per OpenWA matrix (501 on wwjs, unverified native-flow on baileys)
      instagramSupported: false, // OpenWA is WhatsApp-only; Instagram uses Meta Graph API (Phase 6)
      notes: [
        `Engine configured: ${wwjsSelected ? 'whatsapp-web.js (initial dev engine)' : engine}. Both wwjs and baileys automate unofficial protocols and carry restriction risk.`,
        'RAM and throughput ceilings remain provisional until benchmarked against live containerized load.',
        'OpenWA integration is bound to Phase 6; live outbound calls remain blocked in Phase 1.',
      ],
    };
  }

  async sendMessage(
    req: OutboundMessageRequest,
  ): Promise<OutboundDispatchResult> {
    if (!isOpenWaLiveEnabled()) {
      return {
        accepted: false,
        deliveryState: 'BLOCKED_LIVE_DISABLED',
        detail:
          'Live OpenWA transport is disabled in Phase 1 (ENABLE_OPENWA_LIVE=false).',
      };
    }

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
        detail: 'Recipient opt-out active; blocked before gateway call.',
      };
    }
    if (!req.hasExplicitConsent) {
      return {
        accepted: false,
        deliveryState: 'BLOCKED_CONSENT',
        detail: 'Missing explicit recipient opt-in consent.',
      };
    }

    // Phase 6 will wire HTTP calls to POST /api/sessions/:sessionId/messages/send-text
    // with server-only X-API-Key, Idempotency-Key, and UNKNOWN_OUTCOME handling.
    return {
      accepted: false,
      deliveryState: 'BLOCKED_LIVE_DISABLED',
      detail: 'Live OpenWA HTTP dispatch is deferred until Phase 6.',
    };
  }
}
