import * as crypto from 'crypto';
import * as http from 'http';
import { BadRequestException } from '@nestjs/common';
import { FutureInstagramProviderStub } from '../messaging/future-provider.stub';
import {
  defaultNormalizeRecipientIdentity,
  verifyOpenWaWebhookSignature,
} from '../messaging/messaging-provider.port';
import { OpenWaProviderAdapter } from '../messaging/openwa-provider.adapter';
import { canAdvanceMessageState, maskPhoneNumber } from './communication-lifecycle.util';
import { CommunicationConsentService } from './communication-consent.service';
import { CommunicationTemplatesService } from './communication-templates.service';
import { CommunicationWacrmService } from './communication-wacrm.service';

describe('Owner Phase 6 Communication & OpenWA Unit Suite', () => {
  const mockPrisma = {} as never;
  const mockAudit = {} as never;
  const consentService = new CommunicationConsentService(mockPrisma, mockAudit);
  const templatesService = new CommunicationTemplatesService(mockPrisma, mockAudit);
  const openWaAdapter = new OpenWaProviderAdapter();
  const igStub = new FutureInstagramProviderStub();

  describe('OpenWA Webhook HMAC-SHA256 Signature Verification', () => {
    it('verifies exact rawBody constant-time sha256 signature and rejects tamper/wrong length', () => {
      const secret = 'super-secret-webhook-key-v1';
      const rawBody = Buffer.from(
        JSON.stringify({ event: 'message.received', data: { body: 'Hi fee?', from: '919840011223@c.us' } }),
        'utf8',
      );
      const validSig =
        'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

      expect(verifyOpenWaWebhookSignature(rawBody, secret, validSig)).toBe(true);

      // Tamper 1 character
      const tamperedBody = Buffer.from(rawBody.toString('utf8').replace('Hi fee?', 'Hi fee!'), 'utf8');
      expect(verifyOpenWaWebhookSignature(tamperedBody, secret, validSig)).toBe(false);

      // Wrong secret, missing prefix, truncated hex
      expect(verifyOpenWaWebhookSignature(rawBody, 'wrong-secret', validSig)).toBe(false);
      expect(verifyOpenWaWebhookSignature(rawBody, secret, validSig.replace('sha256=', ''))).toBe(false);
      expect(verifyOpenWaWebhookSignature(rawBody, secret, 'sha256=deadbeef')).toBe(false);
      expect(verifyOpenWaWebhookSignature(rawBody, secret, undefined)).toBe(false);
    });
  });

  describe('Identity Normalization (@c.us, @lid, @g.us, IG) & Phone Masking', () => {
    it('normalizes phone/JID without fabricating phones for @lid or @g.us', () => {
      const waPhone = defaultNormalizeRecipientIdentity('+91 98400-11223', 'WHATSAPP_OPENWA');
      expect(waPhone.valid).toBe(true);
      expect(waPhone.chatId).toBe('919840011223@c.us');
      expect(waPhone.normalizedPhone).toBe('9840011223');
      expect(waPhone.normalizedE164).toBe('+919840011223');
      expect(waPhone.senderLid).toBeNull();

      const lid = defaultNormalizeRecipientIdentity('1029384756@lid', 'WHATSAPP_OPENWA');
      expect(lid.valid).toBe(true);
      expect(lid.chatId).toBe('1029384756@lid');
      expect(lid.senderLid).toBe('1029384756@lid');
      expect(lid.normalizedPhone).toBeNull();
      expect(lid.normalizedE164).toBeNull();

      const group = defaultNormalizeRecipientIdentity('12036300012345@g.us', 'WHATSAPP_OPENWA');
      expect(group.valid).toBe(true);
      expect(group.isGroup).toBe(true);
      expect(group.normalizedPhone).toBeNull();

      const ig = defaultNormalizeRecipientIdentity('@Chennai_Lifter', 'INSTAGRAM_META');
      expect(ig.valid).toBe(true);
      expect(ig.chatId).toBe('chennai_lifter');
      expect(ig.normalizedPhone).toBeNull();

      expect(maskPhoneNumber('+91 98400 11223')).toBe('91****1223');
    });
  });

  describe('Monotonic Delivery State Progression', () => {
    it('advances forward cleanly and blocks stale out-of-order regressions', () => {
      expect(canAdvanceMessageState('QUEUED', 'PROVIDER_ACCEPTED')).toBe(true);
      expect(canAdvanceMessageState('PROVIDER_ACCEPTED', 'SENT')).toBe(true);
      expect(canAdvanceMessageState('SENT', 'DELIVERED')).toBe(true);
      expect(canAdvanceMessageState('DELIVERED', 'READ')).toBe(true);

      // Stale out-of-order webhook attempts must NOT downgrade READ/DELIVERED
      expect(canAdvanceMessageState('DELIVERED', 'SENT')).toBe(false);
      expect(canAdvanceMessageState('READ', 'DELIVERED')).toBe(false);
      expect(canAdvanceMessageState('DELIVERED', 'FAILED')).toBe(false);
      expect(canAdvanceMessageState('READ', 'UNKNOWN')).toBe(false);
      expect(canAdvanceMessageState('CANCELLED', 'QUEUED')).toBe(false);

      // Reconciling UNKNOWN / FAILED is permitted
      expect(canAdvanceMessageState('UNKNOWN', 'SENT')).toBe(true);
      expect(canAdvanceMessageState('FAILED', 'QUEUED')).toBe(true);
    });
  });

  describe('Multilingual STOP & Opt-Out Evaluation', () => {
    it('classifies English, Tamil, Hindi clear opt-outs and flags ambiguous phrasing', () => {
      expect(consentService.evaluateOptOutSignal('STOP').status).toBe('OPT_OUT_CLEAR');
      expect(consentService.evaluateOptOutSignal('unsubscribe me please').status).toBe('OPT_OUT_CLEAR');
      expect(consentService.evaluateOptOutSignal('Message anupadhinga vendam').status).toBe('OPT_OUT_CLEAR');
      expect(consentService.evaluateOptOutSignal('நிறுத்தவும்').status).toBe('OPT_OUT_CLEAR');
      expect(consentService.evaluateOptOutSignal('message mat bhejo').status).toBe('OPT_OUT_CLEAR');

      expect(consentService.evaluateOptOutSignal('too many messages lately').status).toBe('REVIEW_REQUIRED');
      expect(
        consentService.evaluateOptOutSignal('Hi, what is the fee for three months?').status,
      ).toBe('NO_OPTOUT');
    });
  });

  describe('Deterministic Template Renderer & Safety Validation', () => {
    it('renders approved placeholders deterministically and rejects unsafe/missing tokens', () => {
      const ok = templatesService.renderDeterministic(
        'Hi {{MemberName}}, invoice {{InvoiceNumber}} total {{InvoiceAmount}} from {{GymName}}.',
        {
          MemberName: 'Priya Menon',
          InvoiceNumber: 'INV-001',
          InvoiceAmount: 'INR 6000.00',
          GymName: 'FORGE Fitness',
        },
      );
      expect(ok.renderedText).toBe(
        'Hi Priya Menon, invoice INV-001 total INR 6000.00 from FORGE Fitness.',
      );
      expect(ok.usedKeys).toEqual(['MemberName', 'InvoiceNumber', 'InvoiceAmount', 'GymName']);

      expect(() =>
        templatesService.renderDeterministic('Hi {{MemberName}}, due {{OutstandingAmount}}', {
          MemberName: 'Priya Menon',
        }),
      ).toThrow(BadRequestException);

      expect(() =>
        templatesService.extractTemplatePlaceholders('Hi {{UnknownHack}}'),
      ).toThrow(BadRequestException);

      expect(() =>
        templatesService.extractTemplatePlaceholders('Hello ${process.exit(1)}'),
      ).toThrow(BadRequestException);
    });
  });

  describe('OpenWA Capability Matrix, Safe Gate & Loopback HTTP Protocol (Level 2 & 3)', () => {
    it('reports honest engine capabilities and blocks live calls while ENABLE_OPENWA_LIVE=false', async () => {
      const prevLive = process.env.ENABLE_OPENWA_LIVE;
      process.env.ENABLE_OPENWA_LIVE = 'false';
      try {
        const wwjsCap = openWaAdapter.getCapabilities('WWJS');
        const baileysCap = openWaAdapter.getCapabilities('BAILEYS');
        expect(wwjsCap.supportsReceiptReadback).toBe(true);
        expect(baileysCap.supportsReceiptReadback).toBe(false);
        expect(baileysCap.supportsNativeButtons).toBe(false);
        expect(baileysCap.instagramSupported).toBe(false);

        const blockedSend = await openWaAdapter.sendMessage({
          organizationId: 'org1',
          branchId: 'br1',
          channel: 'WHATSAPP_OPENWA',
          recipientAddress: '919840011223@c.us',
          bodyText: 'Test',
          idempotencyKey: 'k1',
          hasExplicitConsent: true,
          isOptedOut: false,
          messagingPaused: false,
        });
        expect(blockedSend.accepted).toBe(false);
        expect(blockedSend.deliveryState).toBe('BLOCKED_LIVE_DISABLED');

        const baileysReceipt = await openWaAdapter.checkMessageStatus({
          sessionId: 'sess1',
          chatId: '919840011223@c.us',
          messageId: 'm1',
          engine: 'BAILEYS',
        });
        expect(baileysReceipt.supported).toBe(false);

        const igBlocked = await igStub.sendMessage({
          organizationId: 'org1',
          branchId: 'br1',
          channel: 'INSTAGRAM_META',
          recipientAddress: '@test',
          bodyText: 'Hello',
          idempotencyKey: 'ig1',
          hasExplicitConsent: true,
          isOptedOut: false,
          messagingPaused: false,
        });
        expect(igBlocked.accepted).toBe(false);
        expect(igBlocked.normalizedMessageState).toBe('SUPPRESSED');
      } finally {
        process.env.ENABLE_OPENWA_LIVE = prevLive;
      }
    });

    it('validates OpenWaProviderAdapter HTTP headers, PROVIDER_ACCEPTED, 504 UNKNOWN_OUTCOME, and health telemetry against loopback HTTP mock', async () => {
      const receivedRequests: Array<{ url: string; apiKey?: string; idemKey?: string; body?: string }> = [];
      let mode: 'OK' | 'TIMEOUT_504' | 'BAD_400' = 'OK';

      const srv = http.createServer((req, res) => {
        const chunks: Buffer[] = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          receivedRequests.push({
            url: req.url || '',
            apiKey: req.headers['x-api-key'] as string | undefined,
            idemKey: req.headers['idempotency-key'] as string | undefined,
            body: raw,
          });
          if (req.url === '/api/health/ready') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ status: 'ok', version: '0.34.0-loopback', uptime: 12 }));
            return;
          }
          if (mode === 'TIMEOUT_504') {
            res.writeHead(504, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'Gateway timeout' }));
            return;
          }
          if (mode === 'BAD_400') {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'Invalid JID' }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ messageId: 'openwa_msg_001', resolvedChatId: '919840011223@c.us' }));
        });
      });

      await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
      const addr = srv.address();
      if (!addr || typeof addr === 'string') throw new Error('Failed loopback server bind');
      const loopbackUrl = `http://127.0.0.1:${addr.port}`;

      const prevP2 = process.env.ENABLE_PHASE2_WORKSPACES;
      const prevOwner = process.env.ENABLE_OWNER_CONSOLE;
      const prevLive = process.env.ENABLE_OPENWA_LIVE;
      const prevUrl = process.env.OPENWA_BASE_URL;
      const prevKey = process.env.OPENWA_API_KEY;
      process.env.ENABLE_PHASE2_WORKSPACES = 'true';
      process.env.ENABLE_OWNER_CONSOLE = 'true';
      process.env.ENABLE_OPENWA_LIVE = 'true';
      process.env.OPENWA_BASE_URL = loopbackUrl;
      process.env.OPENWA_API_KEY = 'loopback_unit_api_key';

      try {
        const health = await openWaAdapter.probeHealth();
        expect(health.reachable).toBe(true);
        expect(health.status).toBe('UP');

        const okSend = await openWaAdapter.sendMessage({
          organizationId: 'org1',
          branchId: 'br1',
          channel: 'WHATSAPP_OPENWA',
          providerSessionId: 'forge-loopback',
          recipientAddress: '+91 98400 11223',
          bodyText: 'Invoice INV-001 attached',
          messageKind: 'DOCUMENT',
          mediaBase64: Buffer.from('%PDF-1.4\n', 'utf8').toString('base64'),
          mediaMimeType: 'application/pdf',
          filename: 'INV-001.pdf',
          idempotencyKey: 'idem-doc-1',
          hasExplicitConsent: true,
          isOptedOut: false,
          messagingPaused: false,
        });
        expect(okSend.accepted).toBe(true);
        expect(okSend.deliveryState).toBe('PROVIDER_ACCEPTED');
        expect(okSend.externalMessageId).toBe('openwa_msg_001');
        const docReq = receivedRequests.find((r) => r.url.includes('send-document'));
        expect(docReq?.url).toBe('/api/sessions/forge-loopback/messages/send-document');
        expect(docReq?.apiKey).toBe('loopback_unit_api_key');
        expect(docReq?.idemKey).toBe('idem-doc-1');

        mode = 'TIMEOUT_504';
        const ambigSend = await openWaAdapter.sendMessage({
          organizationId: 'org1',
          branchId: 'br1',
          channel: 'WHATSAPP_OPENWA',
          providerSessionId: 'forge-loopback',
          recipientAddress: '919840011223@c.us',
          bodyText: 'Retry risk check',
          idempotencyKey: 'idem-ambig-1',
          hasExplicitConsent: true,
          isOptedOut: false,
          messagingPaused: false,
        });
        expect(ambigSend.accepted).toBe(false);
        expect(ambigSend.deliveryState).toBe('UNKNOWN_OUTCOME');
        expect(ambigSend.normalizedMessageState).toBe('UNKNOWN');

        mode = 'BAD_400';
        const failSend = await openWaAdapter.sendMessage({
          organizationId: 'org1',
          branchId: 'br1',
          channel: 'WHATSAPP_OPENWA',
          providerSessionId: 'forge-loopback',
          recipientAddress: '919840011223@c.us',
          bodyText: 'Invalid check',
          idempotencyKey: 'idem-bad-1',
          hasExplicitConsent: true,
          isOptedOut: false,
          messagingPaused: false,
        });
        expect(failSend.accepted).toBe(false);
        expect(failSend.deliveryState).toBe('FAILED');
      } finally {
        if (prevP2 === undefined) delete process.env.ENABLE_PHASE2_WORKSPACES;
        else process.env.ENABLE_PHASE2_WORKSPACES = prevP2;
        if (prevOwner === undefined) delete process.env.ENABLE_OWNER_CONSOLE;
        else process.env.ENABLE_OWNER_CONSOLE = prevOwner;
        if (prevLive === undefined) delete process.env.ENABLE_OPENWA_LIVE;
        else process.env.ENABLE_OPENWA_LIVE = prevLive;
        if (prevUrl === undefined) delete process.env.OPENWA_BASE_URL;
        else process.env.OPENWA_BASE_URL = prevUrl;
        if (prevKey === undefined) delete process.env.OPENWA_API_KEY;
        else process.env.OPENWA_API_KEY = prevKey;
        await new Promise<void>((resolve) => srv.close(() => resolve()));
      }
    });
  });

  describe('CommunicationWacrmService Grounded KB & Support Tickets', () => {
    it('grounds replies from matching Knowledge entries, active plans, and branch address without fabricating data', async () => {
      const fakePrisma = {
        businessConversation: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'conv-1',
            organizationId: 'org-1',
            branchId: 'br-1',
            title: 'Lokesh',
            branch: { id: 'br-1', name: 'Adyar Flagship', city: 'Chennai', address: '42 Sardar Patel Rd' },
            contact: { id: 'ct-1', fullName: 'Lokesh' },
            messages: [{ direction: 'INBOUND', bodyText: 'What is the monthly fee and gym timing location?' }],
          }),
        },
        orgKnowledgeEntry: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'kb-1',
              branchId: 'br-1',
              category: 'HOURS',
              title: 'Adyar Morning & Evening Timings',
              contentText: 'Open 5:30 AM to 10:00 PM Monday through Saturday.',
              keywordsJson: JSON.stringify(['timing', 'hours', 'open']),
              isActive: true,
            },
          ]),
        },
        membershipPlan: {
          findMany: jest.fn().mockResolvedValue([
            { name: 'Pro Monthly', durationDays: 30, pricePaise: BigInt(299900) },
          ]),
        },
        organization: {
          findUnique: jest.fn().mockResolvedValue({ name: 'Iron House Fitness' }),
        },
      };
      const wacrm = new CommunicationWacrmService(fakePrisma as never, { record: jest.fn() } as never);
      const reply = await wacrm.suggestGroundedReply('org-1', 'conv-1', {});
      expect(reply.isStrictlyGrounded).toBe(true);
      expect(reply.groundedSources.map((s) => s.type)).toEqual(expect.arrayContaining(['KB', 'PLAN', 'BRANCH']));
      expect(reply.draftText).toContain('Open 5:30 AM to 10:00 PM');
      expect(reply.draftText).toContain('Pro Monthly (30d)');
      expect(reply.draftText).toContain('42 Sardar Patel Rd, Chennai');
    });

    it('upserts Knowledge entries and creates numbered Support Tickets with SLA hours', async () => {
      const fakeAudit = { record: jest.fn().mockResolvedValue(undefined) };
      const fakePrisma = {
        orgKnowledgeEntry: {
          create: jest.fn().mockResolvedValue({
            id: 'kb-99',
            branchId: null,
            category: 'POLICIES',
            title: 'Freeze Policy',
            contentText: 'Up to 14 days freeze per quarter.',
            keywordsJson: '["freeze"]',
            isActive: true,
          }),
        },
        businessConversation: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'conv-1',
            organizationId: 'org-1',
            branchId: 'br-1',
            contactId: 'ct-1',
            customerId: null,
          }),
        },
        supportTicket: {
          count: jest.fn().mockResolvedValue(4),
          create: jest.fn().mockImplementation(async ({ data }) => ({ id: 'tkt-5', ...data })),
        },
      };
      const wacrm = new CommunicationWacrmService(fakePrisma as never, fakeAudit as never);
      const saved = await wacrm.upsertKnowledgeEntry('org-1', 'owner-1', {
        category: 'POLICIES',
        title: 'Freeze Policy',
        contentText: 'Up to 14 days freeze per quarter.',
        keywords: ['Freeze', ''],
      });
      expect(saved.entry.category).toBe('POLICIES');
      expect(fakeAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'COMM_KNOWLEDGE_ENTRY_SAVED' }),
      );

      const createdTicket = await wacrm.createSupportTicket('org-1', 'owner-1', {
        conversationId: 'conv-1',
        subject: 'Billing receipt mismatch',
        priority: 'URGENT',
      });
      expect(createdTicket.ticket.ticketNumber).toBe('TKT-1005');
      expect(createdTicket.ticket.priority).toBe('URGENT');
      expect(createdTicket.ticket.status).toBe('OPEN');
    });
  });
});
