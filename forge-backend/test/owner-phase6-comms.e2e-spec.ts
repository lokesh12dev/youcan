import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { execFileSync } from 'child_process';
import * as crypto from 'crypto';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

jest.setTimeout(120000);

function parsePdfIndependently(buffer: Buffer): { total: number; text: string } {
  const script = `
    const fs = require('fs');
    const { PDFParse } = require('pdf-parse');
    (async () => {
      const buf = fs.readFileSync(0);
      const parser = new PDFParse({ data: buf });
      const res = await parser.getText();
      await parser.destroy();
      process.stdout.write(JSON.stringify({ total: res.total, text: res.text }));
    })().catch((e) => {
      console.error(e);
      process.exit(1);
    });
  `;
  const raw = execFileSync(process.execPath, ['-e', script], {
    input: buffer,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
  return JSON.parse(raw) as { total: number; text: string };
}

interface ResWrap<T = Record<string, unknown>> {
  status: number;
  body: T;
  text: string;
  buf: Buffer;
}

describe('FORGE Owner Phase 6 — OpenWA, Business Inbox, E-Billing, Templates, Consent & Workflows (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;

  let ownerToken: string;
  let ownerBToken: string;
  let mgrToken: string;
  let recToken: string;
  let recUserId: string;
  let acctToken: string;
  let trainerToken: string;
  let trainerUserId: string;
  let clientToken: string;
  let clientUserId: string;

  let orgId: string;
  let orgBId: string;
  let entityId: string;
  let branch1Id: string;
  let branch2Id: string;
  let bank1020Id: string;

  let mockCh1Id: string;
  let openWaCh2Id: string;
  let openWaSessionId: string;
  let sharedPlanId: string;

  async function api<T = Record<string, unknown>>(
    method: string,
    path: string,
    options: { token?: string; body?: unknown; headers?: Record<string, string>; rawBody?: string } = {},
  ): Promise<ResWrap<T>> {
    const bodyPayload =
      options.rawBody !== undefined
        ? options.rawBody
        : options.body !== undefined
          ? JSON.stringify(options.body)
          : undefined;
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(bodyPayload !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        ...(options.headers ?? {}),
      },
      body: bodyPayload,
    });
    const buf = Buffer.from(await res.arrayBuffer());
    const text = buf.toString('utf8');
    let parsed = {} as T;
    try {
      parsed = text ? (JSON.parse(text) as T) : ({} as T);
    } catch {
      parsed = {} as T;
    }
    return { status: res.status, body: parsed, text, buf };
  }

  async function getAccountBal(code: string): Promise<string> {
    const tb = await api<{
      rows: Array<{
        code: string;
        closingDebit: { amountDecimal: string };
        closingCredit: { amountDecimal: string };
      }>;
    }>('GET', `/owner/organizations/${orgId}/accounting/reports/trial-balance?legalEntityId=${entityId}`, {
      token: ownerToken,
    });
    expect(tb.status).toBe(200);
    const tbRow = tb.body.rows.find((r) => r.code === code);
    if (!tbRow) return '0.00';
    return Number(tbRow.closingCredit.amountDecimal) > 0
      ? tbRow.closingCredit.amountDecimal
      : tbRow.closingDebit.amountDecimal;
  }

  beforeAll(async () => {
    if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.includes('forge_test')) {
      throw new Error(
        `Refusing to run Phase 6 E2E outside forge_test (got ${process.env.DATABASE_URL})`,
      );
    }
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'owner-phase6-comms-e2e-jwt-secret-min-32-chars';
    process.env.ENABLE_PHASE2_WORKSPACES = 'true';
    process.env.ENABLE_OWNER_CONSOLE = 'true';
    process.env.ENABLE_OPENWA_LIVE = 'false';
    process.env.ENABLE_INSTAGRAM_LIVE = 'false';
    process.env.OPENWA_WEBHOOK_SECRET = 'phase6_e2e_openwa_hmac_secret';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();
    await app.listen(0, '127.0.0.1');
    baseUrl = `${(await app.getUrl()).replace('[::1]', '127.0.0.1')}/api/v1`;
    prisma = app.get(PrismaService);

    const pwHash = await bcrypt.hash('ForgeStrong#123', 10);
    const tag = `p6_${Date.now()}`;

    const mkUser = async (prefix: string, role: 'OWNER' | 'TRAINER' | 'CLIENT') => {
      const email = `${prefix.toLowerCase()}_${tag}@forge.test`;
      const u = await prisma.user.create({
        data: { email, passwordHash: pwHash, name: `${prefix} ${tag}`, role },
      });
      const login = await api<{ accessToken: string }>('POST', '/auth/login', {
        body: { identifier: email, password: 'ForgeStrong#123' },
      });
      expect(login.status).toBe(201);
      return { id: u.id, email, token: login.body.accessToken };
    };

    const [owner, ownerB, mgr, rec, acct, trn, cli] = await Promise.all([
      mkUser('ownerP6A', 'OWNER'),
      mkUser('ownerP6B', 'OWNER'),
      mkUser('mgrP6A1', 'CLIENT'),
      mkUser('recP6A1', 'CLIENT'),
      mkUser('acctP6A', 'CLIENT'),
      mkUser('coachP6A1', 'TRAINER'),
      mkUser('clientP6', 'CLIENT'),
    ]);

    ownerToken = owner.token;
    ownerBToken = ownerB.token;
    mgrToken = mgr.token;
    recToken = rec.token;
    recUserId = rec.id;
    acctToken = acct.token;
    trainerToken = trn.token;
    trainerUserId = trn.id;
    clientToken = cli.token;
    clientUserId = cli.id;

    const orgRes = await api<{
      organization: { id: string };
      legalEntity: { id: string };
      branch: { id: string };
    }>('POST', '/owner/organizations', {
      token: ownerToken,
      body: {
        name: `Forge Phase 6 Comms Gym ${tag}`,
        legalBusinessName: `Forge Phase 6 Comms Pvt Ltd ${tag}`,
        initialBranchCode: 'M6A',
        initialBranchName: 'Chennai Flagship Comms',
        fiscalYearStartMonth: 4,
      },
    });
    expect(orgRes.status).toBe(201);
    orgId = orgRes.body.organization.id;
    entityId = orgRes.body.legalEntity.id;
    branch1Id = orgRes.body.branch.id;

    const br2 = await api<{ id: string }>('POST', `/owner/organizations/${orgId}/branches`, {
      token: ownerToken,
      body: { legalEntityId: entityId, code: 'OMR6', name: 'OMR Comms Studio' },
    });
    expect(br2.status).toBe(201);
    branch2Id = br2.body.id;

    const orgB = await api<{ organization: { id: string } }>('POST', '/owner/organizations', {
      token: ownerBToken,
      body: {
        name: `Rival P6 ${tag}`,
        initialBranchCode: 'BLR6',
        initialBranchName: 'Bengaluru Rival Comms',
      },
    });
    expect(orgB.status).toBe(201);
    orgBId = orgB.body.organization.id;

    const assign = async (email: string, role: string, branches: string[], all: boolean) => {
      const r = await api('POST', `/owner/organizations/${orgId}/memberships`, {
        token: ownerToken,
        body: {
          email,
          role,
          scopeMode: all ? 'ALL_BRANCHES' : 'SELECTED_BRANCHES',
          ...(all ? {} : { branchIds: branches }),
        },
      });
      expect(r.status).toBe(201);
    };

    await assign(mgr.email, 'BRANCH_MANAGER', [branch1Id], false);
    await assign(rec.email, 'SALES_RECEPTION', [branch1Id], false);
    await assign(acct.email, 'ACCOUNTANT', [], true);
    await assign(trn.email, 'TRAINER', [branch1Id], false);

    const initAcc = await api('POST', `/owner/organizations/${orgId}/accounting/initialize`, {
      token: ownerToken,
      body: { legalEntityId: entityId },
    });
    expect(initAcc.status).toBe(201);

    const banks = await api<{ accounts: Array<{ id: string; glAccountCode: string }> }>(
      'GET',
      `/owner/organizations/${orgId}/finance/banking/accounts?legalEntityId=${entityId}`,
      { token: ownerToken },
    );
    bank1020Id = banks.body.accounts.find((b) => b.glAccountCode === '1020')!.id;

    // Disable quiet hours in E2E policy so scheduled/campaign queue execution runs deterministically at any clock hour
    const pol = await api('PATCH', `/owner/organizations/${orgId}/communication/policy`, {
      token: ownerToken,
      body: { quietHoursEnabled: false, maxAttemptsPerMessage: 2 },
    });
    expect(pol.status).toBe(200);
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('Scenario A: Multi-account WhatsApp & OpenWA channels, capability matrix, IG Phase 7 guard & cross-account inbound dedup', async () => {
    const chList1 = await api<{
      runtimeFlags: { openWaLiveEnabled: boolean; instagramLiveEnabled: boolean };
      capabilityMatrix: {
        WWJS: { supportsReceiptReadback: boolean; instagramSupported: boolean };
        BAILEYS: { supportsReceiptReadback: boolean; supportsNativeButtons: boolean };
        INSTAGRAM_PHASE7_STUB: { liveEnabled: boolean };
      };
      gatewayHealth: { reachable: boolean };
      accounts: Array<{ id: string; providerMode: string; displayName: string }>;
    }>('GET', `/owner/organizations/${orgId}/communication/channels`, { token: ownerToken });
    expect(chList1.status).toBe(200);
    expect(chList1.body.runtimeFlags.openWaLiveEnabled).toBe(false);
    expect(chList1.body.runtimeFlags.instagramLiveEnabled).toBe(false);
    expect(chList1.body.capabilityMatrix.WWJS.supportsReceiptReadback).toBe(true);
    expect(chList1.body.capabilityMatrix.BAILEYS.supportsReceiptReadback).toBe(false);
    expect(chList1.body.capabilityMatrix.BAILEYS.supportsNativeButtons).toBe(false);
    expect(chList1.body.capabilityMatrix.INSTAGRAM_PHASE7_STUB.liveEnabled).toBe(false);

    // Block Instagram channel creation strictly inside Phase 6
    const igAttempt = await api('POST', `/owner/organizations/${orgId}/communication/channels`, {
      token: ownerToken,
      body: {
        channelType: 'INSTAGRAM_META',
        providerMode: 'META_GRAPH',
        engine: 'MOCK',
        displayName: 'IG DM Attempt',
        branchIds: [branch1Id],
      },
    });
    expect(igAttempt.status).toBe(409);

    // Create Branch 1 Mock WhatsApp Desk (default) & Branch 2 OpenWA Account
    const ch1 = await api<{ id: string; providerMode: string; connectionState: string }>(
      'POST',
      `/owner/organizations/${orgId}/communication/channels`,
      {
        token: ownerToken,
        body: {
          channelType: 'WHATSAPP_OPENWA',
          providerMode: 'MOCK',
          engine: 'MOCK',
          displayName: 'Branch 1 Main WA Sandbox',
          maskedPhoneNumber: '+91 98400 00001',
          branchIds: [branch1Id],
          isDefaultForOrg: true,
        },
      },
    );
    expect(ch1.status).toBe(201);
    expect(ch1.body.connectionState).toBe('CONNECTED');
    mockCh1Id = ch1.body.id;

    const ch2 = await api<{ id: string; providerMode: string; connectionState: string; providerSessionId: string }>(
      'POST',
      `/owner/organizations/${orgId}/communication/channels`,
      {
        token: ownerToken,
        body: {
          channelType: 'WHATSAPP_OPENWA',
          providerMode: 'OPENWA',
          engine: 'WWJS',
          displayName: 'OMR OpenWA Desk',
          maskedPhoneNumber: '+91 98400 00002',
          providerSessionId: `omr-live-${Date.now()}`,
          branchIds: [branch2Id],
        },
      },
    );
    expect(ch2.status).toBe(201);
    expect(ch2.body.connectionState).toBe('DISABLED_BY_POLICY');
    openWaCh2Id = ch2.body.id;
    openWaSessionId = ch2.body.providerSessionId;

    // Multi-account dedup: same providerEventId across TWO different channel accounts yields 2 distinct threads
    const sharedEvtId = `shared-evt-${Date.now()}`;
    const inA = await api<{ idempotentReplay: boolean; conversationId: string }>(
      'POST',
      `/owner/organizations/${orgId}/communication/conversations/simulate-inbound`,
      {
        token: ownerToken,
        body: {
          channelAccountId: mockCh1Id,
          branchId: branch1Id,
          providerEventId: sharedEvtId,
          senderRawId: '919840099901@c.us',
          senderDisplayName: 'Multi Ch1 User',
          bodyText: 'Hello Branch 1 fees?',
        },
      },
    );
    const inB = await api<{ idempotentReplay: boolean; conversationId: string }>(
      'POST',
      `/owner/organizations/${orgId}/communication/conversations/simulate-inbound`,
      {
        token: ownerToken,
        body: {
          channelAccountId: openWaCh2Id,
          branchId: branch2Id,
          providerEventId: sharedEvtId,
          senderRawId: '919840099901@c.us',
          senderDisplayName: 'Multi Ch2 User',
          bodyText: 'Hello Branch 2 fees?',
        },
      },
    );
    expect(inA.status).toBe(201);
    expect(inB.status).toBe(201);
    expect(inA.body.idempotentReplay).toBe(false);
    expect(inB.body.idempotentReplay).toBe(false);
    expect(inA.body.conversationId).not.toBe(inB.body.conversationId);

    // Same channel + same providerEventId replays cleanly
    const inADup = await api<{ idempotentReplay: boolean; conversationId: string }>(
      'POST',
      `/owner/organizations/${orgId}/communication/conversations/simulate-inbound`,
      {
        token: ownerToken,
        body: {
          channelAccountId: mockCh1Id,
          branchId: branch1Id,
          providerEventId: sharedEvtId,
          senderRawId: '919840099901@c.us',
          bodyText: 'Hello Branch 1 fees?',
        },
      },
    );
    expect(inADup.status).toBe(201);
    expect(inADup.body.idempotentReplay).toBe(true);
    expect(inADup.body.conversationId).toBe(inA.body.conversationId);
  });

  it('Scenario B (Section 9 ₹6,000 + E-Billing + Zero GL): Enquiry -> Inbox Note & Attachment -> Quote -> Invoice PDF WA -> Partial ₹4,000 & Final ₹2,000 Cancel Reminders -> RevRec', async () => {
    const todayIso = new Date().toISOString().slice(0, 10);

    // Seed ₹6,000 3-Month Plan
    const planRes = await api<{ id: string }>('POST', `/owner/organizations/${orgId}/finance/membership-plans`, {
      token: ownerToken,
      body: {
        legalEntityId: entityId,
        branchId: branch1Id,
        code: 'GOLD3M_P6',
        name: '3-Month Gold Membership',
        planKind: 'QUARTERLY',
        durationDays: 90,
        durationMonths: 3,
        pricePaiseStr: '600000',
        registrationFeePaiseStr: '0',
        taxMode: 'NONE',
        recognitionPolicy: 'MONTHLY_PRORATED',
      },
    });
    expect(planRes.status).toBe(201);
    const planId = planRes.body.id;
    sharedPlanId = planId;

    // 1. Inbound inquiry -> 1 conv + 1 lead + draft + ZERO GL
    const inboundRes = await api<{
      conversationId: string;
      messageId: string;
      contactId: string;
      leadId: string;
      classification: { detectedIntent: string };
      suggestedDraftText: string;
    }>('POST', `/owner/organizations/${orgId}/communication/conversations/simulate-inbound`, {
      token: recToken,
      body: {
        channelAccountId: mockCh1Id,
        branchId: branch1Id,
        providerEventId: `priya-inq-${Date.now()}`,
        providerMessageId: `wa_priya_1`,
        senderRawId: '919840077701@c.us',
        senderDisplayName: 'Priya Menon',
        bodyText: 'Hi, what is the fee for three months?',
      },
    });
    expect(inboundRes.status).toBe(201);
    expect(inboundRes.body.leadId).toBeTruthy();
    expect(inboundRes.body.classification.detectedIntent).toBe('MEMBERSHIP_PRICING');
    expect(inboundRes.body.suggestedDraftText).toContain('3-Month Gold Membership');

    const convId = inboundRes.body.conversationId;
    const inboundMsgId = inboundRes.body.messageId;
    const leadId = inboundRes.body.leadId;
    const contactId = inboundRes.body.contactId;

    // Internal note (staff-only, never queued externally)
    const noteRes = await api<{ internalNote: boolean; message: { id: string; isInternalNote: boolean } }>(
      'POST',
      `/owner/organizations/${orgId}/communication/conversations/${convId}/messages`,
      {
        token: recToken,
        body: { bodyText: 'Internal note: Priya wants evening slot pricing.', isInternalNote: true },
      },
    );
    expect(noteRes.status).toBe(201);
    expect(noteRes.body.internalNote).toBe(true);
    expect(noteRes.body.message.isInternalNote).toBe(true);

    // Unsafe binary upload rejected by magic bytes
    const unsafeUp = await api('POST', `/owner/organizations/${orgId}/communication/conversations/${convId}/attachments`, {
      token: recToken,
      body: { filename: 'malware.exe', mimeType: 'application/octet-stream', contentBase64: Buffer.from('MZ\x90\x00evil').toString('base64') },
    });
    expect(unsafeUp.status).toBe(400);

    // Valid PNG attachment upload & outbound quoted reply
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const okUp = await api<{ attachment: { id: string; mimeType: string } }>(
      'POST',
      `/owner/organizations/${orgId}/communication/conversations/${convId}/attachments`,
      {
        token: recToken,
        body: { filename: 'schedule.png', mimeType: 'image/png', contentBase64: validPng.toString('base64') },
      },
    );
    expect(okUp.status).toBe(201);
    expect(okUp.body.attachment.mimeType).toBe('image/png');

    const replyRes = await api<{ internalNote: boolean; message: { id: string; state: string }; job: { id: string } }>(
      'POST',
      `/owner/organizations/${orgId}/communication/conversations/${convId}/messages`,
      {
        token: recToken,
        body: {
          bodyText: 'Hi Priya, our 3-Month Gold plan is INR 6,000.00.',
          replyToMessageId: inboundMsgId,
          attachmentId: okUp.body.attachment.id,
        },
      },
    );
    expect(replyRes.status).toBe(201);
    expect(replyRes.body.message.state).toBe('QUEUED');

    const procReply = await api('POST', `/owner/organizations/${orgId}/communication/queue/process`, {
      token: recToken,
      body: { limit: 10 },
    });
    expect(procReply.status).toBe(201);

    // Monotonic ack progression + stale regression guard
    const ackDel = await api<{ updated: boolean; message: { state: string } }>(
      'POST',
      `/owner/organizations/${orgId}/communication/messages/simulate-ack`,
      { token: recToken, body: { messageId: replyRes.body.message.id, targetState: 'DELIVERED' } },
    );
    expect(ackDel.status).toBe(201);
    expect(ackDel.body.message.state).toBe('DELIVERED');

    const ackRead = await api<{ updated: boolean; message: { state: string } }>(
      'POST',
      `/owner/organizations/${orgId}/communication/messages/simulate-ack`,
      { token: recToken, body: { messageId: replyRes.body.message.id, targetState: 'READ' } },
    );
    expect(ackRead.status).toBe(201);
    expect(ackRead.body.message.state).toBe('READ');

    const staleAck = await api<{ updated: boolean; currentState: string }>(
      'POST',
      `/owner/organizations/${orgId}/communication/messages/simulate-ack`,
      { token: recToken, body: { messageId: replyRes.body.message.id, targetState: 'SENT' } },
    );
    expect(staleAck.status).toBe(201);
    expect(staleAck.body.updated).toBe(false);
    expect(staleAck.body.currentState).toBe('READ');

    // Assign & resolve inbox conversation
    const assignRes = await api('POST', `/owner/organizations/${orgId}/communication/conversations/${convId}/assign`, {
      token: mgrToken,
      body: { assignedToUserId: recUserId },
    });
    expect(assignRes.status).toBe(201);

    // Quotation -> Accept -> Convert to ₹6,000 Membership + Posted Invoice
    const qRes = await api<{ id: string }>('POST', `/owner/organizations/${orgId}/crm/quotations`, {
      token: recToken,
      body: {
        legalEntityId: entityId,
        branchId: branch1Id,
        leadId,
        contactId,
        issueDate: todayIso,
        expiryDate: todayIso,
        taxMode: 'NONE',
        lines: [
          {
            itemType: 'MEMBERSHIP_PLAN',
            membershipPlanId: planId,
            description: '3-Month Gold Membership',
            quantity: '1',
            unitPricePaiseStr: '600000',
          },
        ],
      },
    });
    expect(qRes.status).toBe(201);

    const qAcc = await api('POST', `/owner/organizations/${orgId}/crm/quotations/${qRes.body.id}/accept`, {
      token: recToken,
    });
    expect(qAcc.status).toBe(201);

    const convRes = await api<{
      conversion: { customerId: string; invoiceId: string };
    }>('POST', `/owner/organizations/${orgId}/crm/leads/${leadId}/convert`, {
      token: mgrToken,
      body: {
        idempotencyKey: `conv-p6-${leadId}`,
        legalEntityId: entityId,
        branchId: branch1Id,
        quotationId: qRes.body.id,
        conversionKind: 'MEMBERSHIP',
        membershipPlanId: planId,
        startDate: todayIso,
        postInvoice: true,
      },
    });
    expect(convRes.status).toBe(200);
    const { customerId, invoiceId } = convRes.body.conversion;

    expect(await getAccountBal('1100')).toBe('6000.00');
    expect(await getAccountBal('2110')).toBe('6000.00');
    const jeCountBeforeEbills = await prisma.journalEntry.count({ where: { organizationId: orgId } });

    // Send Official Invoice PDF to WhatsApp (Preview + Actual Send)
    const invPrev = await api<{ previewOnly: boolean; renderedMessage: string; eligibility: { eligible: boolean } }>(
      'POST',
      `/owner/organizations/${orgId}/communication/documents/send`,
      {
        token: acctToken,
        body: {
          documentType: 'INVOICE',
          documentId: invoiceId,
          channelAccountId: mockCh1Id,
          language: 'EN',
          previewOnly: true,
        },
      },
    );
    expect(invPrev.status).toBe(201);
    expect(invPrev.body.previewOnly).toBe(true);
    expect(invPrev.body.renderedMessage).toContain('6000.00');

    const invSend = await api<{
      zeroGlMutationVerified: boolean;
      attachmentId: string;
      documentNumber: string;
      dispatchResult: { status: string; deliveryState: string };
    }>('POST', `/owner/organizations/${orgId}/communication/documents/send`, {
      token: acctToken,
      body: {
        documentType: 'INVOICE',
        documentId: invoiceId,
        channelAccountId: mockCh1Id,
        language: 'EN',
        processImmediately: true,
      },
    });
    expect(invSend.status).toBe(201);
    expect(invSend.body.zeroGlMutationVerified).toBe(true);
    expect(invSend.body.dispatchResult.status).toBe('COMPLETED');

    // Download stored PDF attachment and parse independently!
    const dlPdf = await api('GET', `/owner/organizations/${orgId}/communication/attachments/${invSend.body.attachmentId}`, {
      token: acctToken,
    });
    expect(dlPdf.status).toBe(200);
    expect(dlPdf.buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    const parsedInv = parsePdfIndependently(dlPdf.buf);
    expect(parsedInv.text).toContain(invSend.body.documentNumber);
    expect(parsedInv.text).toContain('6000.00');

    // Strict ZERO GL mutation check after sending Invoice to WhatsApp
    expect(await prisma.journalEntry.count({ where: { organizationId: orgId } })).toBe(jeCountBeforeEbills);
    expect(await getAccountBal('1100')).toBe('6000.00');

    // Sync payment due reminder while ₹6,000 is open
    const sync1 = await api<{ queuedCount: number }>(
      'POST',
      `/owner/organizations/${orgId}/communication/reminders/sync-invoices`,
      { token: ownerToken, body: { channelAccountId: mockCh1Id } },
    );
    expect(sync1.status).toBe(201);
    expect(sync1.body.queuedCount).toBeGreaterThanOrEqual(1);

    // Record ₹4,000 Partial Payment -> auto-cancels ₹6,000 obsolete invoice reminder!
    const pay1 = await api<{ payment: { id: string } }>(
      'POST',
      `/owner/organizations/${orgId}/finance/payments`,
      {
        token: ownerToken,
        body: {
          legalEntityId: entityId,
          branchId: branch1Id,
          customerId,
          financialAccountId: bank1020Id,
          paymentMethod: 'UPI',
          paymentDate: todayIso,
          amountPaiseStr: '400000',
          verifyImmediately: true,
          idempotencyKey: `pay1-p6-${leadId}`,
          allocations: [{ invoiceId, amountPaiseStr: '400000' }],
        },
      },
    );
    expect(pay1.status).toBe(201);
    expect(await getAccountBal('1100')).toBe('2000.00');
    expect(await getAccountBal('1020')).toBe('4000.00');

    const remAfterPay1 = await prisma.outboundMessageJob.findMany({
      where: { organizationId: orgId, sourceDocumentType: 'INVOICE_REMINDER', sourceDocumentId: invoiceId },
    });
    expect(remAfterPay1.every((r) => r.status === 'CANCELLED')).toBe(true);

    // Send Tamil Payment Receipt PDF for ₹4,000
    const rcpSend = await api<{ zeroGlMutationVerified: boolean; attachmentId: string }>(
      'POST',
      `/owner/organizations/${orgId}/communication/documents/send`,
      {
        token: acctToken,
        body: {
          documentType: 'PAYMENT_RECEIPT',
          documentId: pay1.body.payment.id,
          channelAccountId: mockCh1Id,
          language: 'TA',
          processImmediately: true,
        },
      },
    );
    expect(rcpSend.status).toBe(201);
    expect(rcpSend.body.zeroGlMutationVerified).toBe(true);

    // Queue updated ₹2,000 balance reminder, then settle final ₹2,000 -> must auto-cancel again!
    await api('POST', `/owner/organizations/${orgId}/communication/reminders/sync-invoices`, {
      token: ownerToken,
      body: { channelAccountId: mockCh1Id },
    });

    const pay2 = await api('POST', `/owner/organizations/${orgId}/finance/payments`, {
      token: ownerToken,
      body: {
        legalEntityId: entityId,
        branchId: branch1Id,
        customerId,
        financialAccountId: bank1020Id,
        paymentMethod: 'UPI',
        paymentDate: todayIso,
        amountPaiseStr: '200000',
        verifyImmediately: true,
        idempotencyKey: `pay2-p6-${leadId}`,
        allocations: [{ invoiceId, amountPaiseStr: '200000' }],
      },
    });
    expect(pay2.status).toBe(201);
    expect(await getAccountBal('1100')).toBe('0.00');
    expect(await getAccountBal('1020')).toBe('6000.00');

    const remAfterPay2 = await prisma.outboundMessageJob.findMany({
      where: { organizationId: orgId, sourceDocumentType: 'INVOICE_REMINDER', sourceDocumentId: invoiceId },
    });
    expect(remAfterPay2.every((r) => r.status === 'CANCELLED')).toBe(true);

    // Month 1 RevRec & Balanced Ledger + Live Overview KPI Slot
    const revRec = await api('POST', `/owner/organizations/${orgId}/finance/revenue-schedules/recognize`, {
      token: ownerToken,
      body: { legalEntityId: entityId, upToDate: todayIso },
    });
    expect(revRec.status).toBe(201);
    expect(await getAccountBal('4010')).toBe('2000.00');
    expect(await getAccountBal('2110')).toBe('4000.00');

    const ov = await api<{
      phase: number;
      kpiSlots: Array<{ key: string; scheduledPhase: number; status: string }>;
    }>('GET', `/owner/organizations/${orgId}/overview`, { token: ownerToken });
    expect(ov.status).toBe(200);
    expect(ov.body.phase).toBe(6);
    const inboxSlot = ov.body.kpiSlots.find((k) => k.key === 'unread_inbox_messages');
    expect(inboxSlot?.status).toBe('LIVE');
    expect(inboxSlot?.scheduledPhase).toBe(6);
  });

  it('Scenario C: Shared Household Phone Financial 409 Protection & Explicit Recipient Confirmation', async () => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const sharedPhone = '+919840055566';

    // Create household Contact 1 (Anita) & Contact 2 (Vikram) sharing same phone
    const c1 = await api<{ contact: { id: string } }>('POST', `/owner/organizations/${orgId}/crm/contacts`, {
      token: ownerToken,
      body: { branchId: branch1Id, fullName: 'Anita Rao', phone: sharedPhone },
    });
    const c2 = await api<{ contact: { id: string } }>('POST', `/owner/organizations/${orgId}/crm/contacts`, {
      token: ownerToken,
      body: { branchId: branch1Id, fullName: 'Vikram Rao', phone: sharedPhone },
    });
    expect(c1.status).toBe(201);
    expect(c2.status).toBe(201);

    // Direct Customer for Anita linked or sharing phone
    const cust = await api<{ customer: { id: string } }>('POST', `/owner/organizations/${orgId}/finance/customers`, {
      token: ownerToken,
      body: {
        homeBranchId: branch1Id,
        fullName: 'Anita Rao',
        phone: sharedPhone,
        communicationConsent: true,
      },
    });
    expect(cust.status).toBe(201);

    const ctr = await api<{ draftInvoice: { id: string } }>(
      'POST',
      `/owner/organizations/${orgId}/finance/membership-contracts`,
      {
        token: ownerToken,
        body: {
          legalEntityId: entityId,
          branchId: branch1Id,
          customerId: cust.body.customer.id,
          planId: sharedPlanId,
          startDate: todayIso,
          createDraftInvoice: true,
        },
      },
    );
    expect(ctr.status).toBe(201);
    const invId = ctr.body.draftInvoice.id;
    const postInv = await api('POST', `/owner/organizations/${orgId}/finance/invoices/${invId}/post`, {
      token: acctToken,
    });
    expect(postInv.status).toBe(201);

    // Attempting financial e-bill send WITHOUT confirmedContactId MUST return 409 HOUSEHOLD_PHONE_AMBIGUITY!
    const ambigSend = await api<{ code: string; candidates: unknown[] }>(
      'POST',
      `/owner/organizations/${orgId}/communication/documents/send`,
      {
        token: acctToken,
        body: {
          documentType: 'INVOICE',
          documentId: invId,
          channelAccountId: mockCh1Id,
        },
      },
    );
    expect(ambigSend.status).toBe(409);
    expect(ambigSend.body.code).toBe('HOUSEHOLD_PHONE_AMBIGUITY');
    expect(ambigSend.body.candidates.length).toBeGreaterThanOrEqual(2);

    // Confirmed explicit recipient sends cleanly
    const okSend = await api('POST', `/owner/organizations/${orgId}/communication/documents/send`, {
      token: acctToken,
      body: {
        documentType: 'INVOICE',
        documentId: invId,
        channelAccountId: mockCh1Id,
        confirmedContactId: c1.body.contact.id,
        processImmediately: true,
      },
    });
    expect(okSend.status).toBe(201);
  });

  it('Scenario D, E & F: Versioned Templates, Multilingual STOP Opt-Out + Reimport Carryover & Eligible Campaigns', async () => {
    // D. Template Versioning + Validation
    const tplV1 = await api<{ template: { id: string; currentVersion: number; status: string } }>(
      'POST',
      `/owner/organizations/${orgId}/communication/templates`,
      {
        token: ownerToken,
        body: {
          code: 'PROMO_SUMMER_TA',
          name: 'Summer Promo Tamil',
          category: 'PROMOTIONAL',
          language: 'TA',
          bodyText: 'Vanakkam {{MemberName}}, {{GymName}} summer offer active!',
          approveImmediately: true,
        },
      },
    );
    expect(tplV1.status).toBe(201);
    expect(tplV1.body.template.currentVersion).toBe(1);
    expect(tplV1.body.template.status).toBe('APPROVED');

    const tplV2 = await api<{
      template: { id: string; currentVersion: number };
      latestVersion: { id: string; versionNumber: number };
    }>('POST', `/owner/organizations/${orgId}/communication/templates`, {
      token: ownerToken,
      body: {
        code: 'PROMO_SUMMER_TA',
        name: 'Summer Promo Tamil v2',
        category: 'PROMOTIONAL',
        language: 'TA',
        bodyText: 'Vanakkam {{MemberName}}, join {{BranchName}} at {{GymName}} today!',
        approveImmediately: true,
      },
    });
    expect(tplV2.status).toBe(201);
    expect(tplV2.body.template.currentVersion).toBe(2);

    const tplList = await api<{ templates: Array<{ code: string; versions: Array<{ versionNumber: number }> }> }>(
      'GET',
      `/owner/organizations/${orgId}/communication/templates`,
      { token: ownerToken },
    );
    const sumTpl = tplList.body.templates.find((t) => t.code === 'PROMO_SUMMER_TA');
    expect(sumTpl?.versions.length).toBeGreaterThanOrEqual(2);

    // Reject unknown variable or script injection
    const badTpl = await api('POST', `/owner/organizations/${orgId}/communication/templates`, {
      token: ownerToken,
      body: {
        code: 'BAD_INJECT',
        name: 'Bad',
        category: 'OPERATIONAL',
        language: 'EN',
        bodyText: 'Hello {{MemberName}} ${process.exit(1)}',
      },
    });
    expect(badTpl.status).toBe(400);

    // E. Opted-In Lead + Unconsented Lead + Multilingual STOP Lead -> Campaign Filter + Reimport Carryover
    const optInPhone = '9840033311';
    const stopPhone = '9840033322';
    const noPromoPhone = '9840033333';

    const lOpt = await api<{ lead: { id: string; contactId: string } }>(
      'POST',
      `/owner/organizations/${orgId}/crm/leads`,
      {
        token: recToken,
        body: {
          branchId: branch1Id,
          fullName: 'Deepa OptIn',
          phone: `+91${optInPhone}`,
          marketingConsent: true,
        },
      },
    );
    const lNoPromo = await api<{ lead: { id: string; contactId: string } }>(
      'POST',
      `/owner/organizations/${orgId}/crm/leads`,
      {
        token: recToken,
        body: {
          branchId: branch1Id,
          fullName: 'Kiran NoPromo',
          phone: `+91${noPromoPhone}`,
          marketingConsent: false,
        },
      },
    );
    expect(lOpt.status).toBe(201);
    expect(lNoPromo.status).toBe(201);

    // Contact 3 receives inbound first, then sends Tamil/Tanglish STOP!
    const lStopIn = await api<{ conversationId: string; contactId: string }>(
      'POST',
      `/owner/organizations/${orgId}/communication/conversations/simulate-inbound`,
      {
        token: recToken,
        body: {
          channelAccountId: mockCh1Id,
          branchId: branch1Id,
          providerEventId: `stop-init-${Date.now()}`,
          senderRawId: `91${stopPhone}@c.us`,
          senderDisplayName: 'Mani Stop',
          bodyText: 'Any offer?',
        },
      },
    );
    expect(lStopIn.status).toBe(201);

    // Queue a message first for Mani before STOP so we prove STOP cancels pending jobs!
    await api('POST', `/owner/organizations/${orgId}/communication/conversations/${lStopIn.body.conversationId}/messages`, {
      token: recToken,
      body: { bodyText: 'Pending promo followup for Mani' },
    });

    const stopEvt = await api<{ optOutTriggered: boolean; optOutCancelledJobs: number }>(
      'POST',
      `/owner/organizations/${orgId}/communication/conversations/simulate-inbound`,
      {
        token: recToken,
        body: {
          channelAccountId: mockCh1Id,
          branchId: branch1Id,
          providerEventId: `stop-trigger-${Date.now()}`,
          senderRawId: `91${stopPhone}@c.us`,
          senderDisplayName: 'Mani Stop',
          bodyText: 'Message anupadhinga vendam',
        },
      },
    );
    expect(stopEvt.status).toBe(201);
    expect(stopEvt.body.optOutTriggered).toBe(true);
    expect(stopEvt.body.optOutCancelledJobs).toBeGreaterThanOrEqual(1);

    // Outbound message to Mani is now strictly blocked!
    const blockedReply = await api(
      'POST',
      `/owner/organizations/${orgId}/communication/conversations/${lStopIn.body.conversationId}/messages`,
      { token: recToken, body: { bodyText: 'Still messaging you' } },
    );
    expect(blockedReply.status).toBe(409);

    // Reimport Mani via CRM CSV -> suppressed consent MUST carry over as globalOptOut = true!
    const reimportCsv = `fullName,phone,email,source,interest\nMani Reimport,+91${stopPhone},,WALK_IN,Weights`;
    const imp = await api('POST', `/owner/organizations/${orgId}/crm/import/csv`, {
      token: ownerToken,
      body: { branchId: branch1Id, fileName: 'reimport_stop.csv', csvText: reimportCsv },
    });
    expect(imp.status).toBe(201);

    const consentOverview = await api<{
      suppressions: Array<{ normalizedPhone: string | null }>;
      consents: Array<{ globalOptOut: boolean; contact: { displayPhone: string | null } | null }>;
    }>('GET', `/owner/organizations/${orgId}/communication/consent`, { token: ownerToken });
    expect(consentOverview.status).toBe(200);
    expect(consentOverview.body.suppressions.some((s) => s.normalizedPhone === stopPhone)).toBe(true);
    expect(
      consentOverview.body.consents.some(
        (c) => c.contact?.displayPhone?.includes(stopPhone) && c.globalOptOut === true,
      ),
    ).toBe(true);

    // F. Reception cannot create campaigns (403); Branch Manager creates preview excluding non-consented/opted-out rows
    const campForbidden = await api(
      'POST',
      `/owner/organizations/${orgId}/communication/campaigns/preview`,
      {
        token: recToken,
        body: {
          name: 'Unauthorized Camp',
          purpose: 'RBAC guard check',
          category: 'PROMOTIONAL',
          channelAccountId: mockCh1Id,
          branchId: branch1Id,
          templateVersionId: tplV2.body.latestVersion.id,
          audienceFilter: { segment: 'EXPLICIT_CONTACTS', contactIds: [lOpt.body.lead.contactId] },
        },
      },
    );
    expect(campForbidden.status).toBe(403);

    const campPrev = await api<{
      campaign: {
        id: string;
        status: string;
        totalCandidateCount: number;
        eligibleCount: number;
        suppressedCount: number;
        recipients: Array<{ customerId?: string; contactId?: string; eligibilityStatus: string }>;
      };
    }>('POST', `/owner/organizations/${orgId}/communication/campaigns/preview`, {
      token: mgrToken,
      body: {
        name: 'Eligible Open Leads Promo',
        purpose: 'Re-engage opted-in prospects only',
        category: 'PROMOTIONAL',
        channelAccountId: mockCh1Id,
        branchId: branch1Id,
        templateVersionId: tplV2.body.latestVersion.id,
        scheduledAtIso: new Date(Date.now() + 3600_000).toISOString(),
        audienceFilter: {
          segment: 'EXPLICIT_CONTACTS',
          contactIds: [lOpt.body.lead.contactId, lNoPromo.body.lead.contactId, lStopIn.body.contactId],
        },
      },
    });
    expect(campPrev.status).toBe(201);
    expect(campPrev.body.campaign.totalCandidateCount).toBe(3);
    expect(campPrev.body.campaign.eligibleCount).toBe(1);
    expect(campPrev.body.campaign.suppressedCount).toBe(2);

    // Branch Manager without CAMPAIGN_APPROVE cannot self-approve; Owner approves, executes, then cancels
    const unauthApprove = await api(
      'POST',
      `/owner/organizations/${orgId}/communication/campaigns/${campPrev.body.campaign.id}/APPROVE`,
      { token: mgrToken, body: { note: 'Self approve attempt' } },
    );
    expect(unauthApprove.status).toBe(403);

    const approveRes = await api<{ campaign: { status: string } }>(
      'POST',
      `/owner/organizations/${orgId}/communication/campaigns/${campPrev.body.campaign.id}/APPROVE`,
      { token: ownerToken, body: { note: 'Owner checked suppression list' } },
    );
    expect(approveRes.status).toBe(201);
    expect(approveRes.body.campaign.status).toBe('APPROVED');

    const execRes = await api<{ campaign: { status: string } }>(
      'POST',
      `/owner/organizations/${orgId}/communication/campaigns/${campPrev.body.campaign.id}/EXECUTE`,
      { token: ownerToken, body: {} },
    );
    expect(execRes.status).toBe(201);
    expect(execRes.body.campaign.status).toBe('RUNNING');

    const cancelRes = await api<{ campaign: { status: string } }>(
      'POST',
      `/owner/organizations/${orgId}/communication/campaigns/${campPrev.body.campaign.id}/CANCEL`,
      { token: ownerToken, body: { note: 'Verified cancel before processing' } },
    );
    expect(cancelRes.status).toBe(201);
    expect(cancelRes.body.campaign.status).toBe('CANCELLED');
  });

  it('Scenario G, H & I: Timeout UNKNOWN Reconciliation, Automation Workflows A–E Test/Loop Guard & Global Emergency Pause', async () => {
    const convIn = await api<{ conversationId: string }>(
      'POST',
      `/owner/organizations/${orgId}/communication/conversations/simulate-inbound`,
      {
        token: recToken,
        body: {
          channelAccountId: mockCh1Id,
          branchId: branch1Id,
          providerEventId: `unk-conv-${Date.now()}`,
          senderRawId: '919840044401@c.us',
          senderDisplayName: 'Arjun Timeout',
          bodyText: 'Interested in PT coaching',
        },
      },
    );
    expect(convIn.status).toBe(201);

    // Queue with TIMEOUT simulation -> moves cleanly to UNKNOWN_REVIEW without blind retry
    const q1 = await api<{ message: { id: string }; job: { id: string } }>(
      'POST',
      `/owner/organizations/${orgId}/communication/conversations/${convIn.body.conversationId}/messages`,
      {
        token: recToken,
        body: { bodyText: 'PT slots available at 6 PM', simulateOutcome: 'TIMEOUT' },
      },
    );
    expect(q1.status).toBe(201);

    const p1 = await api<{ results: Array<{ jobId: string; status: string }> }>(
      'POST',
      `/owner/organizations/${orgId}/communication/queue/process`,
      { token: recToken, body: { limit: 10 } },
    );
    expect(p1.status).toBe(201);
    expect(p1.body.results.find((r) => r.jobId === q1.body.job.id)?.status).toBe('UNKNOWN_REVIEW');

    // Reconcile as CONFIRMED_SENT
    const recSent = await api<{ status: string }>(
      'POST',
      `/owner/organizations/${orgId}/communication/queue/${q1.body.job.id}/reconcile`,
      {
        token: ownerToken,
        body: { resolution: 'CONFIRMED_SENT', note: 'Verified via OpenWA logs' },
      },
    );
    expect(recSent.status).toBe(201);
    expect(recSent.body.status).toBe('COMPLETED');

    // Second timeout -> reconcile as CONFIRMED_NOT_SENT_RETRY -> processes cleanly
    const q2 = await api<{ job: { id: string } }>(
      'POST',
      `/owner/organizations/${orgId}/communication/conversations/${convIn.body.conversationId}/messages`,
      {
        token: recToken,
        body: { bodyText: 'Following up on PT trial', simulateOutcome: 'TIMEOUT' },
      },
    );
    await api('POST', `/owner/organizations/${orgId}/communication/queue/process`, {
      token: recToken,
      body: { limit: 10 },
    });
    const recRetry = await api(
      'POST',
      `/owner/organizations/${orgId}/communication/queue/${q2.body.job.id}/reconcile`,
      { token: ownerToken, body: { resolution: 'CONFIRMED_NOT_SENT_RETRY' } },
    );
    expect(recRetry.status).toBe(201);
    const p2 = await api<{ results: Array<{ jobId: string; status: string }> }>(
      'POST',
      `/owner/organizations/${orgId}/communication/queue/process`,
      { token: recToken, body: { limit: 10 } },
    );
    expect(p2.body.results.find((r) => r.jobId === q2.body.job.id)?.status).toBe('COMPLETED');

    // H. Workflows A-E bootstrap, dry-run Test Mode, and trigger idempotency loop guard
    const wfList = await api<{ workflows: Array<{ id: string; code: string }> }>(
      'GET',
      `/owner/organizations/${orgId}/communication/workflows`,
      { token: ownerToken },
    );
    expect(wfList.status).toBe(200);
    expect(wfList.body.workflows.length).toBeGreaterThanOrEqual(5);
    const wfA = wfList.body.workflows.find((w) => w.code === 'WF_NEW_MEMBERSHIP')!;

    const wfTest = await api<{
      dryRun: boolean;
      zeroMessagesSent: boolean;
      conditionsEvaluated: { matched: boolean };
      plannedActions: unknown[];
    }>(
      'POST',
      `/owner/organizations/${orgId}/communication/workflows/${wfA.id}/test`,
      { token: ownerToken, body: { samplePayload: { invoiceType: 'MEMBERSHIP', InvoiceNumber: 'INV-DRY-1' } } },
    );
    expect(wfTest.status).toBe(201);
    expect(wfTest.body.dryRun).toBe(true);
    expect(wfTest.body.zeroMessagesSent).toBe(true);
    expect(wfTest.body.conditionsEvaluated.matched).toBe(true);
    expect(wfTest.body.plannedActions.length).toBeGreaterThanOrEqual(2);

    const trig1 = await api<{ idempotentReplay: boolean }>(
      'POST',
      `/owner/organizations/${orgId}/communication/workflows/${wfA.id}/trigger`,
      { token: ownerToken, body: { entityType: 'INVOICE', entityId: 'inv-loop-guard-1' } },
    );
    const trig2 = await api<{ idempotentReplay: boolean }>(
      'POST',
      `/owner/organizations/${orgId}/communication/workflows/${wfA.id}/trigger`,
      { token: ownerToken, body: { entityType: 'INVOICE', entityId: 'inv-loop-guard-1' } },
    );
    expect(trig1.status).toBe(201);
    expect(trig1.body.idempotentReplay).toBe(false);
    expect(trig2.status).toBe(201);
    expect(trig2.body.idempotentReplay).toBe(true);

    // I. Global Emergency Pause blocks outbound send & resume restores it
    const pauseOn = await api('POST', `/owner/organizations/${orgId}/communication/emergency-pause`, {
      token: ownerToken,
      body: { paused: true, reason: 'QA drill pause' },
    });
    expect(pauseOn.status).toBe(201);

    const blockedOnPause = await api(
      'POST',
      `/owner/organizations/${orgId}/communication/conversations/${convIn.body.conversationId}/messages`,
      { token: recToken, body: { bodyText: 'Blocked during emergency pause' } },
    );
    expect(blockedOnPause.status).toBe(409);

    const pauseOff = await api('POST', `/owner/organizations/${orgId}/communication/emergency-pause`, {
      token: ownerToken,
      body: { paused: false },
    });
    expect(pauseOff.status).toBe(201);
  });

  it('Scenario J & K: @Public() OpenWA Webhook HMAC + @lid Identity Preservation + Events Polling + RBAC & /space Isolation', async () => {
    const secret = process.env.OPENWA_WEBHOOK_SECRET!;
    const rawWebhookPayload = JSON.stringify({
      event: 'message.received',
      deliveryId: `deliv-lid-${Date.now()}`,
      sessionId: openWaSessionId,
      data: {
        id: `wa_lid_msg_${Date.now()}`,
        from: '5544332211@lid',
        chatId: '5544332211@lid',
        pushName: 'Privacy Lid Prospect',
        type: 'text',
        body: 'Looking for personal trainer fees at OMR',
        timestamp: Math.floor(Date.now() / 1000),
        fromMe: false,
      },
    });
    const validSig =
      'sha256=' + crypto.createHmac('sha256', secret).update(rawWebhookPayload, 'utf8').digest('hex');

    // Invalid signature & 1-byte body tamper rejected with 401
    const badSig = await api('POST', `/webhooks/openwa/${openWaCh2Id}`, {
      headers: { 'x-openwa-signature': 'sha256=' + '0'.repeat(64), 'x-openwa-event': 'message.received' },
      rawBody: rawWebhookPayload,
    });
    expect(badSig.status).toBe(401);

    const tamperedBody = await api('POST', `/webhooks/openwa/${openWaCh2Id}`, {
      headers: { 'x-openwa-signature': validSig, 'x-openwa-event': 'message.received' },
      rawBody: rawWebhookPayload.replace('OMR', 'OMX'),
    });
    expect(tamperedBody.status).toBe(401);

    // Valid @Public() webhook succeeds & preserves @lid without fabricating a fake phone number!
    const okHook = await api<{
      conversationId: string;
      contactId: string;
      leadId: string;
      isSimulated: boolean;
    }>('POST', `/webhooks/openwa/${openWaCh2Id}`, {
      headers: {
        'x-openwa-signature': validSig,
        'x-openwa-event': 'message.received',
        'x-openwa-delivery-id': `dlv-${Date.now()}`,
      },
      rawBody: rawWebhookPayload,
    });
    expect(okHook.status).toBe(200);
    expect(okHook.body.isSimulated).toBe(false);

    const lidContact = await prisma.crmContact.findUniqueOrThrow({ where: { id: okHook.body.contactId } });
    expect(lidContact.normalizedPhone).toBeNull();
    expect(lidContact.normalizedE164).toBeNull();

    // Events polling returns tenant-scoped events
    const eventsRes = await api<{ events: Array<{ eventType: string }> }>(
      'GET',
      `/owner/organizations/${orgId}/communication/events/since`,
      { token: ownerToken },
    );
    expect(eventsRes.status).toBe(200);
    expect(eventsRes.body.events.length).toBeGreaterThanOrEqual(1);

    // K. RBAC, Cross-Tenant, Branch Isolation & Private /space Separation
    const trainerForbidden = await api('GET', `/owner/organizations/${orgId}/communication/conversations`, {
      token: trainerToken,
    });
    expect(trainerForbidden.status).toBe(403);

    const memberForbidden = await api('GET', `/owner/organizations/${orgId}/communication/channels`, {
      token: clientToken,
    });
    expect(memberForbidden.status).toBe(403);

    const rivalForbidden = await api('GET', `/owner/organizations/${orgId}/communication/conversations`, {
      token: ownerBToken,
    });
    expect(rivalForbidden.status).toBe(403);

    // Branch 1 Receptionist CANNOT open Branch 2 @lid OpenWA conversation!
    const brScopeForbidden = await api(
      'GET',
      `/owner/organizations/${orgId}/communication/conversations/${okHook.body.conversationId}`,
      { token: recToken },
    );
    expect(brScopeForbidden.status).toBe(403);

    // Private Member-Trainer /space message MUST NEVER appear in Owner Business Inbox
    await prisma.spaceMessage.create({
      data: {
        senderId: clientUserId,
        receiverId: trainerUserId,
        type: 'TEXT',
        body: 'PRIVATE_SPACE_COACH_SECRET_9991',
      },
    });
    const inboxSearchSpace = await api<{ conversations: unknown[] }>(
      'GET',
      `/owner/organizations/${orgId}/communication/conversations?search=PRIVATE_SPACE_COACH_SECRET_9991`,
      { token: ownerToken },
    );
    expect(inboxSearchSpace.status).toBe(200);
    expect(inboxSearchSpace.body.conversations.length).toBe(0);

    // Live Analytics summary returns factual non-negative counts
    const analyticsRes = await api<{
      summary: { totalConversations: number; whatsAppLeadsConverted: number };
    }>(
      'GET',
      `/owner/organizations/${orgId}/communication/analytics`,
      { token: ownerToken },
    );
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.summary.totalConversations).toBeGreaterThanOrEqual(4);
    expect(analyticsRes.body.summary.whatsAppLeadsConverted).toBeGreaterThanOrEqual(1);

    // Verify clean separation in Rival Org B
    const orgBChannels = await api('GET', `/owner/organizations/${orgBId}/communication/channels`, {
      token: ownerBToken,
    });
    expect(orgBChannels.status).toBe(200);
  });
});
