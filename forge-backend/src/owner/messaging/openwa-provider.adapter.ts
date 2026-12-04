import { Injectable } from '@nestjs/common';
import { isOpenWaLiveEnabled } from '../../auth/auth.constants';
import {
  defaultNormalizeRecipientIdentity,
  GatewayHealthReport,
  MessagingProviderAdapter,
  NormalizedInboundProviderPayload,
  OutboundDispatchResult,
  OutboundMessageRequest,
  ProviderCapabilityReport,
  ProviderQrResult,
  ProviderSessionResult,
  SupportedChannelKind,
  SupportedWhatsAppEngine,
  verifyOpenWaWebhookSignature,
} from './messaging-provider.port';

/**
 * Isolated OpenWA (v0.34.0 / pilot container v0.33.0, MIT) HTTP adapter.
 * Verified routes (`OpenWA copy/src/modules/`):
 *   GET  /api/health, /api/health/ready
 *   POST /api/sessions, POST /api/sessions/:id/start|stop|logout, GET /api/sessions/:id/qr
 *   POST /api/sessions/:id/webhooks
 *   POST /api/sessions/:id/messages/send-text|send-image|send-document|send-audio|reply
 *   GET  /api/sessions/:id/messages/:chatId/:messageId/receipts
 *
 * Security invariants:
 * - API Key is NEVER returned to callers or logged.
 * - Live outbound messages & phone linking remain strictly fenced behind ENABLE_OPENWA_LIVE=true.
 */
@Injectable()
export class OpenWaProviderAdapter implements MessagingProviderAdapter {
  readonly providerName = 'OpenWaHttpProvider';

  private resolveGatewayConfig() {
    const baseUrl = (process.env.OPENWA_BASE_URL || 'http://127.0.0.1:2785')
      .trim()
      .replace(/\/+$/, '');
    const apiKey = (process.env.OPENWA_API_KEY || '').trim();
    const timeoutMs = Math.max(
      1500,
      Math.min(30000, Number.parseInt(process.env.OPENWA_TIMEOUT_MS || '10000', 10) || 10000),
    );
    return { baseUrl, apiKey, timeoutMs };
  }

  private async requestJson<T>(
    path: string,
    opts: {
      method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
      body?: unknown;
      idempotencyKey?: string;
      requireKey?: boolean;
    } = {},
  ): Promise<{ ok: boolean; status: number; data?: T; errorText?: string; timedOut?: boolean }> {
    const { baseUrl, apiKey, timeoutMs } = this.resolveGatewayConfig();
    if (opts.requireKey && !apiKey) {
      return {
        ok: false,
        status: 401,
        errorText: 'OPENWA_API_KEY is not configured in server environment.',
      };
    }

    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (apiKey) {
      headers['X-API-Key'] = apiKey;
    }
    if (opts.idempotencyKey) {
      headers['Idempotency-Key'] = opts.idempotencyKey;
    }
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    try {
      const response = await fetch(`${baseUrl}${path}`, {
        method: opts.method ?? 'GET',
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await response.text();
      let parsed: T | undefined;
      try {
        parsed = text ? (JSON.parse(text) as T) : undefined;
      } catch {
        parsed = undefined;
      }
      return {
        ok: response.ok,
        status: response.status,
        data: parsed,
        errorText: response.ok ? undefined : text.slice(0, 300),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isTimeout = /abort|timeout|econnreset|und_err_headers_timeout/i.test(msg);
      return {
        ok: false,
        status: isTimeout ? 504 : 503,
        timedOut: true,
        errorText: msg.slice(0, 240),
      };
    }
  }

  getCapabilities(engine: SupportedWhatsAppEngine): ProviderCapabilityReport {
    const isBaileys = engine === 'BAILEYS';
    return {
      provider: this.providerName,
      engine,
      liveEnabled: isOpenWaLiveEnabled(),
      supportsSessionLinking: true,
      supportsText: true,
      supportsImage: true,
      supportsDocumentPdf: true,
      supportsAudioVoice: true,
      supportsVideo: true,
      supportsQuotedReply: true,
      supportsDeliveryAck: true,
      supportsReadAck: true,
      supportsReceiptReadback: !isBaileys, // Baileys throws 501 on GET .../receipts per OpenWA capability matrix
      supportsNativeButtons: false, // 501 on wwjs, unverified native-flow on baileys
      supportsCalling: false, // Call event logs only; calling actions disabled intentionally
      instagramSupported: false, // Instagram strictly separated to Phase 7
      notes: [
        isBaileys
          ? 'OpenWA Baileys (7.0.0-rc14): browser-free socket; REST receipt read-back unavailable (501), webhooks provide message.ack.'
          : 'OpenWA whatsapp-web.js (1.34.8): headless Chromium session (initial dev engine); supports REST receipts & media.',
        'Both engines automate unofficial protocols and carry restriction/session hazards (no unlimited sending claim).',
        'Live WhatsApp outbound remains disabled until ENABLE_OPENWA_LIVE=true is explicitly authorized.',
      ],
    };
  }

  normalizeRecipientIdentity(rawAddress: string, channel: SupportedChannelKind) {
    return defaultNormalizeRecipientIdentity(rawAddress, channel);
  }

  async probeHealth(): Promise<GatewayHealthReport> {
    const started = Date.now();
    const { baseUrl } = this.resolveGatewayConfig();
    if (!baseUrl) {
      return {
        reachable: false,
        baseUrlConfigured: false,
        status: 'UNCONFIGURED',
        readinessOk: false,
        latencyMs: 0,
        detail: 'OPENWA_BASE_URL is not configured.',
      };
    }

    const health = await this.requestJson<{ status?: string; version?: string }>('/api/health');
    if (!health.ok) {
      return {
        reachable: false,
        baseUrlConfigured: true,
        status: 'DOWN',
        readinessOk: false,
        latencyMs: Date.now() - started,
        detail: `OpenWA gateway health probe failed (HTTP ${health.status}): ${health.errorText ?? 'unreachable'}`,
      };
    }

    const ready = await this.requestJson<{ status?: string; details?: Record<string, unknown> }>(
      '/api/health/ready',
    );
    return {
      reachable: true,
      baseUrlConfigured: true,
      status: 'UP',
      readinessOk: ready.ok && ready.data?.status === 'ok',
      version: health.data?.version,
      latencyMs: Date.now() - started,
      detail: ready.ok
        ? 'OpenWA gateway healthy and database ready.'
        : `OpenWA reachable, readiness reported HTTP ${ready.status}.`,
    };
  }

  async createSession(params: {
    name: string;
    webhookUrl?: string;
    webhookSecret?: string;
  }): Promise<ProviderSessionResult> {
    if (!isOpenWaLiveEnabled()) {
      return {
        ok: false,
        providerState: 'disabled_by_policy',
        httpStatus: 403,
        detail: 'Live OpenWA session creation requires ENABLE_OPENWA_LIVE=true.',
      };
    }

    const res = await this.requestJson<{ id?: string; status?: string; name?: string }>(
      '/api/sessions',
      {
        method: 'POST',
        requireKey: true,
        body: {
          name: params.name,
          config: {
            autoRejectCalls: false,
            maxReconnectAttempts: 5,
            reconnectBaseDelay: 5000,
          },
        },
      },
    );
    if (!res.ok || !res.data?.id) {
      return {
        ok: false,
        providerState: 'error',
        httpStatus: res.status,
        detail: res.errorText || `OpenWA session create returned HTTP ${res.status}.`,
      };
    }

    if (params.webhookUrl && params.webhookSecret) {
      await this.requestJson(`/api/sessions/${encodeURIComponent(res.data.id)}/webhooks`, {
        method: 'POST',
        requireKey: true,
        body: {
          url: params.webhookUrl,
          events: [
            'message.received',
            'message.sent',
            'message.ack',
            'message.failed',
            'session.status',
            'session.qr',
            'session.authenticated',
            'session.disconnected',
            'session.restriction',
          ],
          secret: params.webhookSecret,
          active: true,
        },
      });
    }

    return {
      ok: true,
      sessionId: res.data.id,
      providerState: res.data.status ?? 'created',
      httpStatus: res.status,
      detail: 'OpenWA session created.',
    };
  }

  async startSession(sessionId: string): Promise<ProviderSessionResult> {
    if (!isOpenWaLiveEnabled()) {
      return {
        ok: false,
        providerState: 'disabled_by_policy',
        httpStatus: 403,
        detail: 'Live OpenWA session start requires ENABLE_OPENWA_LIVE=true.',
      };
    }
    const res = await this.requestJson<{
      id?: string;
      status?: string;
      phone?: string | null;
      pushName?: string | null;
      engineLoaded?: boolean;
      lastError?: string | null;
    }>(`/api/sessions/${encodeURIComponent(sessionId)}/start`, {
      method: 'POST',
      requireKey: true,
    });
    return {
      ok: res.ok,
      sessionId,
      providerState: res.data?.status ?? (res.ok ? 'initializing' : 'error'),
      phone: res.data?.phone ?? null,
      pushName: res.data?.pushName ?? null,
      engineLoaded: res.data?.engineLoaded,
      lastError: res.data?.lastError ?? res.errorText ?? null,
      httpStatus: res.status,
      detail: res.ok ? 'Session start requested cleanly.' : res.errorText || 'Session start failed.',
    };
  }

  async getSessionStatus(sessionId: string): Promise<ProviderSessionResult> {
    const res = await this.requestJson<{
      id?: string;
      status?: string;
      phone?: string | null;
      pushName?: string | null;
      engineLoaded?: boolean;
      restriction?: Record<string, unknown> | null;
      lastError?: string | null;
    }>(`/api/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'GET',
      requireKey: true,
    });
    return {
      ok: res.ok,
      sessionId,
      providerState: res.data?.status ?? 'error',
      phone: res.data?.phone ?? null,
      pushName: res.data?.pushName ?? null,
      engineLoaded: res.data?.engineLoaded,
      restriction: res.data?.restriction ?? null,
      lastError: res.data?.lastError ?? res.errorText ?? null,
      httpStatus: res.status,
      detail: res.ok ? 'Session status synchronized from OpenWA.' : res.errorText || 'Session status unavailable.',
    };
  }

  async getSessionQr(sessionId: string): Promise<ProviderQrResult> {
    if (!isOpenWaLiveEnabled()) {
      return {
        available: false,
        detail: 'QR session pairing disabled while ENABLE_OPENWA_LIVE=false.',
      };
    }
    const res = await this.requestJson<{ qrCode?: string; qr?: string }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/qr`,
      { method: 'GET', requireKey: true },
    );
    const qrPayload = res.data?.qrCode || res.data?.qr || null;
    if (!res.ok || !qrPayload) {
      return {
        available: false,
        detail: res.errorText || `QR not ready (HTTP ${res.status}).`,
      };
    }
    return {
      available: true,
      qrPayload,
      qrFormat: qrPayload.startsWith('data:') ? 'DATA_URL' : 'RAW',
      detail: 'Ephemeral session-linking QR retrieved (not logged or persisted).',
    };
  }

  async stopSession(sessionId: string): Promise<ProviderSessionResult> {
    if (!isOpenWaLiveEnabled()) {
      return {
        ok: false,
        providerState: 'disabled_by_policy',
        httpStatus: 403,
        detail: 'Live OpenWA session control disabled while ENABLE_OPENWA_LIVE=false.',
      };
    }
    const res = await this.requestJson<{ status?: string }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/stop`,
      { method: 'POST', requireKey: true },
    );
    return {
      ok: res.ok,
      sessionId,
      providerState: res.data?.status ?? 'disconnected',
      httpStatus: res.status,
      detail: res.ok ? 'Session stopped cleanly.' : res.errorText || 'Session stop incomplete.',
    };
  }

  async logoutSession(sessionId: string): Promise<ProviderSessionResult> {
    if (!isOpenWaLiveEnabled()) {
      return {
        ok: false,
        providerState: 'disabled_by_policy',
        httpStatus: 403,
        detail: 'Live OpenWA logout disabled while ENABLE_OPENWA_LIVE=false.',
      };
    }
    const res = await this.requestJson<{ status?: string }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/logout`,
      { method: 'POST', requireKey: true },
    );
    return {
      ok: res.ok,
      sessionId,
      providerState: res.data?.status ?? 'disconnected',
      httpStatus: res.status,
      detail: res.ok ? 'Session unlinked and logged out cleanly.' : res.errorText || 'Logout incomplete.',
    };
  }

  async checkMessageStatus(params: {
    sessionId: string;
    chatId: string;
    messageId: string;
    engine: SupportedWhatsAppEngine;
  }) {
    if (params.engine === 'BAILEYS') {
      return {
        supported: false,
        detail: 'Baileys engine answers 501 on REST receipt read-back; rely on message.ack webhooks.',
      };
    }
    const res = await this.requestJson<{ status?: string; ack?: number }>(
      `/api/sessions/${encodeURIComponent(params.sessionId)}/messages/${encodeURIComponent(params.chatId)}/${encodeURIComponent(params.messageId)}/receipts`,
      { method: 'GET', requireKey: true },
    );
    if (!res.ok) {
      return {
        supported: res.status !== 501,
        detail: res.errorText || `Receipt lookup failed (HTTP ${res.status}).`,
      };
    }
    return {
      supported: true,
      status: res.data?.status ?? String(res.data?.ack ?? 'UNKNOWN'),
      detail: 'Receipt status retrieved from OpenWA.',
    };
  }

  verifyIncomingWebhook(
    rawBody: string | Buffer,
    signatureHeader: string | undefined,
    secret: string,
  ): boolean {
    return verifyOpenWaWebhookSignature(rawBody, secret, signatureHeader);
  }

  normalizeInboundEvent(
    eventHeader: string | undefined,
    payload: Record<string, unknown>,
  ): NormalizedInboundProviderPayload {
    const data =
      payload.data && typeof payload.data === 'object'
        ? (payload.data as Record<string, unknown>)
        : payload;
    const eventType = String(eventHeader || payload.event || 'message.received');
    const providerEventId = String(
      payload.deliveryId || payload.idempotencyKey || data.id || data.messageId || `evt_${Date.now()}`,
    );
    const chatId = data.chatId ? String(data.chatId) : data.from ? String(data.from) : null;
    const senderRawId = data.author
      ? String(data.author)
      : data.from
        ? String(data.from)
        : chatId;
    const rawTs = data.timestamp ?? payload.timestamp;
    let timestamp = new Date();
    if (typeof rawTs === 'number') {
      timestamp = new Date(rawTs < 1e12 ? rawTs * 1000 : rawTs);
    } else if (typeof rawTs === 'string') {
      const parsed = new Date(rawTs);
      if (!Number.isNaN(parsed.getTime())) timestamp = parsed;
    }

    const ackNum = typeof data.ack === 'number' ? data.ack : null;
    const ackStatus = data.status ? String(data.status).toUpperCase() : null;
    const rawRedacted: Record<string, unknown> = {
      eventType,
      sessionId: payload.sessionId ?? null,
      chatKind: data.kind ?? null,
      type: data.type ?? 'text',
      hasMedia: Boolean(data.hasMedia),
      ack: ackNum,
      status: ackStatus,
    };

    return {
      provider: 'OPENWA',
      eventType,
      providerEventId,
      providerMessageId: data.id ? String(data.id) : data.messageId ? String(data.messageId) : null,
      providerSessionId: payload.sessionId ? String(payload.sessionId) : null,
      senderRawId,
      chatId,
      senderDisplayName: data.pushName
        ? String(data.pushName)
        : data.senderName
          ? String(data.senderName)
          : data.notifyName
            ? String(data.notifyName)
            : null,
      messageType: String(data.type || 'text'),
      bodyText: String(data.body ?? data.caption ?? ''),
      quotedMessageId: data.quotedMessageId ? String(data.quotedMessageId) : null,
      ackLevel: ackNum,
      ackStatus,
      hasMedia: Boolean(data.hasMedia),
      timestamp,
      fromMe: Boolean(data.fromMe),
      isGroup: Boolean(data.isGroup || (chatId && chatId.endsWith('@g.us'))),
      isStatusBroadcast: Boolean(
        data.isStatusBroadcast || (chatId && chatId.includes('status@broadcast')),
      ),
      rawRedacted,
    };
  }

  async sendMessage(
    req: OutboundMessageRequest,
  ): Promise<OutboundDispatchResult> {
    if (!isOpenWaLiveEnabled()) {
      return {
        accepted: false,
        deliveryState: 'BLOCKED_LIVE_DISABLED',
        normalizedMessageState: 'SUPPRESSED',
        detail:
          'Live OpenWA transport is disabled (ENABLE_OPENWA_LIVE=false). Enable only after deployment authorization.',
      };
    }

    if (req.messagingPaused) {
      return {
        accepted: false,
        deliveryState: 'BLOCKED_PAUSED',
        normalizedMessageState: 'SUPPRESSED',
        detail: 'Emergency messaging pause is active for this organization or branch.',
      };
    }
    if (req.isOptedOut) {
      return {
        accepted: false,
        deliveryState: 'BLOCKED_OPTOUT',
        normalizedMessageState: 'SUPPRESSED',
        detail: 'Recipient opt-out active; blocked cleanly before gateway call.',
      };
    }
    if (!req.hasExplicitConsent) {
      return {
        accepted: false,
        deliveryState: 'BLOCKED_CONSENT',
        normalizedMessageState: 'SUPPRESSED',
        detail: 'Missing explicit recipient opt-in consent.',
      };
    }

    if (!req.providerSessionId) {
      return {
        accepted: false,
        deliveryState: 'FAILED',
        normalizedMessageState: 'FAILED',
        detail: 'OpenWA session ID missing on channel account.',
      };
    }

    const identity = this.normalizeRecipientIdentity(req.recipientAddress, 'WHATSAPP_OPENWA');
    if (!identity.valid || !identity.chatId) {
      return {
        accepted: false,
        deliveryState: 'FAILED',
        normalizedMessageState: 'FAILED',
        detail: identity.reason || 'Invalid WhatsApp recipient JID.',
      };
    }

    const sid = encodeURIComponent(req.providerSessionId);
    const kind = req.messageKind ?? 'TEXT';
    let route = `/api/sessions/${sid}/messages/send-text`;
    let payload: Record<string, unknown> = {
      chatId: identity.chatId,
      text: req.bodyText,
      linkPreview: false,
      ...(req.quotedProviderMessageId ? { quotedMessageId: req.quotedProviderMessageId } : {}),
    };

    if (kind === 'DOCUMENT') {
      route = `/api/sessions/${sid}/messages/send-document`;
      payload = {
        chatId: identity.chatId,
        base64: req.mediaBase64,
        mimetype: req.mediaMimeType || 'application/pdf',
        filename: req.filename || 'document.pdf',
        caption: req.caption || req.bodyText,
        ...(req.quotedProviderMessageId ? { quotedMessageId: req.quotedProviderMessageId } : {}),
      };
    } else if (kind === 'IMAGE') {
      route = `/api/sessions/${sid}/messages/send-image`;
      payload = {
        chatId: identity.chatId,
        base64: req.mediaBase64,
        mimetype: req.mediaMimeType || 'image/jpeg',
        caption: req.caption || req.bodyText,
        ...(req.quotedProviderMessageId ? { quotedMessageId: req.quotedProviderMessageId } : {}),
      };
    } else if (kind === 'AUDIO') {
      route = `/api/sessions/${sid}/messages/send-audio`;
      payload = {
        chatId: identity.chatId,
        base64: req.mediaBase64,
        mimetype: req.mediaMimeType || 'audio/ogg; codecs=opus',
        ptt: true,
        ...(req.quotedProviderMessageId ? { quotedMessageId: req.quotedProviderMessageId } : {}),
      };
    }

    const res = await this.requestJson<{
      id?: string;
      messageId?: string;
      resolvedChatId?: string;
    }>(route, {
      method: 'POST',
      requireKey: true,
      idempotencyKey: req.idempotencyKey,
      body: payload,
    });

    if (res.timedOut || res.status === 502 || res.status === 503 || res.status === 504) {
      return {
        accepted: false,
        deliveryState: 'UNKNOWN_OUTCOME',
        normalizedMessageState: 'UNKNOWN',
        httpStatus: res.status,
        resolvedChatId: identity.chatId,
        detail: `Ambiguous OpenWA response (HTTP ${res.status}): ${res.errorText ?? 'timeout'} — queued for reconciliation rather than blind retry.`,
      };
    }

    if (!res.ok) {
      return {
        accepted: false,
        deliveryState: 'FAILED',
        normalizedMessageState: 'FAILED',
        httpStatus: res.status,
        resolvedChatId: identity.chatId,
        detail: res.errorText || `OpenWA send refused (HTTP ${res.status}).`,
      };
    }

    return {
      accepted: true,
      deliveryState: 'PROVIDER_ACCEPTED',
      normalizedMessageState: 'PROVIDER_ACCEPTED',
      externalMessageId: res.data?.messageId || res.data?.id,
      resolvedChatId: res.data?.resolvedChatId || identity.chatId,
      httpStatus: res.status,
      detail: 'OpenWA gateway accepted message; awaiting WhatsApp message.ack delivery evidence.',
    };
  }
}
