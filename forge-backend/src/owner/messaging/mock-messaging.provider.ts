import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';
import {
  defaultNormalizeRecipientIdentity,
  GatewayHealthReport,
  MessagingProviderAdapter,
  OutboundDispatchResult,
  OutboundMessageRequest,
  ProviderCapabilityReport,
  ProviderQrResult,
  ProviderSessionResult,
  SupportedChannelKind,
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
      supportsSessionLinking: true,
      supportsText: true,
      supportsImage: true,
      supportsDocumentPdf: true,
      supportsAudioVoice: true,
      supportsVideo: true,
      supportsQuotedReply: true,
      supportsDeliveryAck: true,
      supportsReadAck: false, // Read receipts disabled unless genuine simulated ACK explicitly arrives
      supportsReceiptReadback: false,
      supportsNativeButtons: false,
      supportsCalling: false,
      instagramSupported: false,
      notes: [
        'Deterministic MockMessagingProvider active for isolated QA and sandbox workflows (zero live customer network calls).',
        'Enforces global/channel pause, opt-out suppression, explicit consent, idempotency, and UNKNOWN_OUTCOME timeout simulation.',
      ],
    };
  }

  normalizeRecipientIdentity(rawAddress: string, channel: SupportedChannelKind) {
    return defaultNormalizeRecipientIdentity(rawAddress, channel);
  }

  async probeHealth(): Promise<GatewayHealthReport> {
    return {
      reachable: true,
      baseUrlConfigured: false,
      status: 'UP',
      readinessOk: true,
      version: 'mock-sim-6.0',
      latencyMs: 0,
      detail: 'MockMessagingProvider is active in memory; no external WhatsApp gateway required.',
    };
  }

  async createSession(params: { name: string }): Promise<ProviderSessionResult> {
    return {
      ok: true,
      sessionId: `mock_sess_${crypto.createHash('sha256').update(params.name).digest('hex').slice(0, 10)}`,
      providerState: 'ready',
      engineLoaded: false,
      detail: 'Simulated mock session provisioned cleanly.',
    };
  }

  async startSession(sessionId: string): Promise<ProviderSessionResult> {
    return {
      ok: true,
      sessionId,
      providerState: 'ready',
      engineLoaded: false,
      detail: 'Mock session switched to CONNECTED (simulated).',
    };
  }

  async getSessionStatus(sessionId: string): Promise<ProviderSessionResult> {
    return {
      ok: true,
      sessionId,
      providerState: 'ready',
      engineLoaded: false,
      detail: 'Mock session healthy (zero external socket).',
    };
  }

  async getSessionQr(sessionId: string): Promise<ProviderQrResult> {
    return {
      available: false,
      qrPayload: null,
      qrFormat: 'MOCK_EPHEMERAL',
      detail: `Mock provider does not link physical phones (${sessionId}). Switch engine to OpenWA WWJS/Baileys when authorized for live pairing.`,
    };
  }

  async stopSession(sessionId: string): Promise<ProviderSessionResult> {
    return {
      ok: true,
      sessionId,
      providerState: 'disconnected',
      engineLoaded: false,
      detail: 'Mock session disconnected cleanly.',
    };
  }

  async logoutSession(sessionId: string): Promise<ProviderSessionResult> {
    return this.stopSession(sessionId);
  }

  async sendMessage(
    req: OutboundMessageRequest,
  ): Promise<OutboundDispatchResult> {
    if (req.messagingPaused) {
      return {
        accepted: false,
        deliveryState: 'BLOCKED_PAUSED',
        normalizedMessageState: 'SUPPRESSED',
        detail: 'Emergency messaging pause is active for this organization or channel.',
      };
    }
    if (req.isOptedOut) {
      return {
        accepted: false,
        deliveryState: 'BLOCKED_OPTOUT',
        normalizedMessageState: 'SUPPRESSED',
        detail: 'Recipient has opted out / suppressed; outbound blocked cleanly.',
      };
    }
    if (!req.hasExplicitConsent) {
      return {
        accepted: false,
        deliveryState: 'BLOCKED_CONSENT',
        normalizedMessageState: 'SUPPRESSED',
        detail: 'Explicit recipient consent is required before automated messaging.',
      };
    }

    const identity = this.normalizeRecipientIdentity(req.recipientAddress, req.channel);
    if (!identity.valid || !identity.chatId) {
      return {
        accepted: false,
        deliveryState: 'FAILED',
        normalizedMessageState: 'FAILED',
        detail: identity.reason || 'Invalid recipient identifier.',
      };
    }

    if (req.simulateOutcome === 'TIMEOUT') {
      return {
        accepted: false,
        deliveryState: 'UNKNOWN_OUTCOME',
        normalizedMessageState: 'UNKNOWN',
        resolvedChatId: identity.chatId,
        detail:
          'Simulated provider timeout after send request: recorded UNKNOWN_OUTCOME for reconciliation without blind duplicate retry.',
      };
    }

    if (req.simulateOutcome === 'ERROR') {
      return {
        accepted: false,
        deliveryState: 'FAILED',
        normalizedMessageState: 'FAILED',
        resolvedChatId: identity.chatId,
        httpStatus: 502,
        detail: 'Simulated downstream transport error; marked FAILED safely.',
      };
    }

    const digest = crypto
      .createHash('sha256')
      .update(`${req.branchId}:${req.idempotencyKey}:${identity.chatId}`)
      .digest('hex')
      .slice(0, 12);

    return {
      accepted: true,
      deliveryState: 'MOCK_DELIVERED',
      normalizedMessageState: 'PROVIDER_ACCEPTED',
      externalMessageId: `mock_${digest}`,
      resolvedChatId: identity.chatId,
      httpStatus: 201,
      detail: `Simulated dispatch accepted via MockMessagingProvider (${req.messageKind ?? 'TEXT'}, zero external network traffic).`,
    };
  }
}
