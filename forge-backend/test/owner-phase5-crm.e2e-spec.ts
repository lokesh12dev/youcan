import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { execFileSync } from 'child_process';
import * as bcrypt from 'bcryptjs';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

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

jest.setTimeout(90000);

interface ResWrap<T = Record<string, unknown>> {
  status: number;
  body: T;
  text: string;
  buf: Buffer;
}

describe('FORGE Owner Phase 5 — Multi-Branch CRM, Kanban, Trials, Quotations, Conversion & Comms (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;

  let ownerToken: string;
  let ownerBToken: string;
  let mgrToken: string;
  let recToken: string;
  let recUserId: string;
  let mgrUserId: string;
  let trainerToken: string;
  let trainerUserId: string;
  let clientToken: string;

  let orgId: string;
  let orgBId: string;
  let entityId: string;
  let branch1Id: string;
  let branch2Id: string;
  let bank1020Id: string;

  async function api<T = Record<string, unknown>>(
    method: string,
    path: string,
    options: { token?: string; body?: unknown } = {},
  ): Promise<ResWrap<T>> {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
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
    const bs = await api<{
      assets: { rows: Array<{ code: string; balance: { amountDecimal: string } }> };
      liabilities: { rows: Array<{ code: string; balance: { amountDecimal: string } }> };
    }>('GET', `/owner/organizations/${orgId}/accounting/reports/balance-sheet?legalEntityId=${entityId}`, {
      token: ownerToken,
    });
    expect(bs.status).toBe(200);
    const allBs = [...bs.body.assets.rows, ...bs.body.liabilities.rows];
    const foundBs = allBs.find((r) => r.code === code);
    if (foundBs) return foundBs.balance.amountDecimal;

    const tb = await api<{
      rows: Array<{ code: string; closingDebit: { amountDecimal: string }; closingCredit: { amountDecimal: string } }>;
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
        `Refusing to run Phase 5 E2E outside forge_test (got ${process.env.DATABASE_URL})`,
      );
    }
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'owner-phase5-crm-e2e-jwt-secret-min-32-chars';
    process.env.ENABLE_PHASE2_WORKSPACES = 'true';
    process.env.ENABLE_OWNER_CONSOLE = 'true';
    process.env.ENABLE_OPENWA_LIVE = 'false';
    process.env.ENABLE_INSTAGRAM_LIVE = 'false';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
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
    const tag = `p5_${Date.now()}`;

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

    const [owner, ownerB, mgr, rec, trn, cli] = await Promise.all([
      mkUser('ownerP5A', 'OWNER'),
      mkUser('ownerP5B', 'OWNER'),
      mkUser('mgrP5A1', 'CLIENT'),
      mkUser('recP5A1', 'CLIENT'),
      mkUser('coachP5A1', 'TRAINER'),
      mkUser('clientP5', 'CLIENT'),
    ]);

    ownerToken = owner.token;
    ownerBToken = ownerB.token;
    mgrToken = mgr.token;
    mgrUserId = mgr.id;
    recToken = rec.token;
    recUserId = rec.id;
    trainerToken = trn.token;
    trainerUserId = trn.id;
    clientToken = cli.token;

    const orgRes = await api<{
      organization: { id: string };
      legalEntity: { id: string };
      branch: { id: string };
    }>('POST', '/owner/organizations', {
      token: ownerToken,
      body: {
        name: `Forge Phase 5 CRM Gym ${tag}`,
        legalBusinessName: `Forge Phase 5 CRM Pvt Ltd ${tag}`,
        initialBranchCode: 'M5A',
        initialBranchName: 'Chennai Flagship CRM',
        fiscalYearStartMonth: 4,
      },
    });
    expect(orgRes.status).toBe(201);
    orgId = orgRes.body.organization.id;
    entityId = orgRes.body.legalEntity.id;
    branch1Id = orgRes.body.branch.id;

    const br2 = await api<{ id: string }>('POST', `/owner/organizations/${orgId}/branches`, {
      token: ownerToken,
      body: { legalEntityId: entityId, code: 'OMR5', name: 'OMR Studio' },
    });
    expect(br2.status).toBe(201);
    branch2Id = br2.body.id;

    const orgB = await api<{ organization: { id: string } }>('POST', '/owner/organizations', {
      token: ownerBToken,
      body: {
        name: `Rival P5 ${tag}`,
        initialBranchCode: 'BLR5',
        initialBranchName: 'Bengaluru Rival',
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
  });

  afterAll(async () => {
    await app.close();
  });

  it('Scenario A (Section 9): ₹6,000 3-Month Membership Enquiry -> Mock WA -> Trial -> Quote PDF -> Convert -> Partial & Final Payments -> Month 1 RevRec', async () => {
    const todayIso = new Date().toISOString().slice(0, 10);

    // Seed ₹6,000 3-Month Membership Plan (MONTHLY_PRORATED over 3 months -> ₹2,000/month)
    const planRes = await api<{ id: string; price: { amountPaiseStr: string } }>(
      'POST',
      `/owner/organizations/${orgId}/finance/membership-plans`,
      {
        token: ownerToken,
        body: {
          legalEntityId: entityId,
          branchId: branch1Id,
          code: 'GOLD3M',
          name: '3-Month Gold Membership',
          planKind: 'QUARTERLY',
          durationDays: 90,
          durationMonths: 3,
          pricePaiseStr: '600000',
          registrationFeePaiseStr: '0',
          taxMode: 'NONE',
          recognitionPolicy: 'MONTHLY_PRORATED',
        },
      },
    );
    expect(planRes.status).toBe(201);
    const planId = planRes.body.id;

    // Step 1: Inbound Simulated WhatsApp Enquiry (idempotent + ZERO GL)
    const inboundBody = {
      channel: 'WHATSAPP_MOCK',
      branchId: branch1Id,
      channelAccountId: 'wa-branch1-sandbox',
      providerEventId: `wa-evt-${Date.now()}`,
      senderRawId: '919840011122@c.us',
      senderDisplayName: 'Karthik Rajan',
      bodyText: 'Hi, how much for a three-month membership?',
    };
    const in1 = await api<{
      idempotentReplay: boolean;
      isSimulated: boolean;
      leadId: string;
      contactId: string;
      classification: { detectedIntent: string; confidenceScore: number; reviewRequired: boolean };
      suggestedDraft: { id: string; draftBody: string; status: string };
    }>('POST', `/owner/organizations/${orgId}/crm/comms/simulate-inbound`, {
      token: recToken,
      body: inboundBody,
    });
    expect(in1.status).toBe(201);
    expect(in1.body.idempotentReplay).toBe(false);
    expect(in1.body.isSimulated).toBe(true);
    expect(in1.body.classification.detectedIntent).toBe('MEMBERSHIP_PRICING');
    expect(in1.body.classification.reviewRequired).toBe(false);
    expect(in1.body.suggestedDraft.draftBody).toContain('3-Month Gold Membership');

    // Duplicate providerEventId must replay cleanly
    const inDup = await api<{ idempotentReplay: boolean; leadId: string }>(
      'POST',
      `/owner/organizations/${orgId}/crm/comms/simulate-inbound`,
      { token: recToken, body: inboundBody },
    );
    expect(inDup.status).toBe(201);
    expect(inDup.body.idempotentReplay).toBe(true);
    expect(inDup.body.leadId).toBe(in1.body.leadId);

    const leadId = in1.body.leadId;
    const contactId = in1.body.contactId;

    // Verify ZERO GL entries after lead & inbound creation
    expect(await getAccountBal('1100')).toBe('0.00');
    expect(await getAccountBal('2110')).toBe('0.00');

    // Fetch board & verify optimistic concurrency + WON guard
    const board = await api<{
      pipeline: { id: string; stages: Array<{ id: string; code: string }> };
      columns: Array<{ stage: { code: string }; totalCount: number; cards: Array<{ id: string; version: number }> }>;
    }>('GET', `/owner/organizations/${orgId}/crm/board?branchId=${branch1Id}`, { token: recToken });
    expect(board.status).toBe(200);
    const stages = board.body.pipeline.stages;
    expect(stages.length).toBeGreaterThanOrEqual(11);
    const stageByCode = new Map(stages.map((s) => [s.code, s.id]));

    // Cannot drag directly into CONVERTED without conversion workflow
    const wonBypass = await api('POST', `/owner/organizations/${orgId}/crm/leads/${leadId}/move-stage`, {
      token: recToken,
      body: { toStageId: stageByCode.get('CONVERTED'), expectedVersion: 1 },
    });
    expect(wonBypass.status).toBe(400);

    // Step 2: Advance Lead -> CONTACTED, Book Trial -> Completed
    const mv1 = await api<{ lead: { version: number; currentStage: { code: string } } }>(
      'POST',
      `/owner/organizations/${orgId}/crm/leads/${leadId}/move-stage`,
      {
        token: recToken,
        body: {
          toStageId: stageByCode.get('CONTACTED'),
          expectedVersion: 1,
          idempotencyKey: `mv-contacted-${leadId}`,
        },
      },
    );
    expect(mv1.status).toBe(201);
    expect(mv1.body.lead.version).toBe(2);
    expect(mv1.body.lead.currentStage.code).toBe('CONTACTED');

    // Stale expectedVersion=1 -> 409 Conflict
    const staleMv = await api('POST', `/owner/organizations/${orgId}/crm/leads/${leadId}/move-stage`, {
      token: recToken,
      body: { toStageId: stageByCode.get('INTERESTED'), expectedVersion: 1 },
    });
    expect(staleMv.status).toBe(409);

    // Book Trial with temporary visitor pass & mark COMPLETED
    const startTrial = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
    const trialRes = await api<{ id: string; temporaryPassCode: string; status: string }>(
      'POST',
      `/owner/organizations/${orgId}/crm/trials`,
      {
        token: recToken,
        body: {
          legalEntityId: entityId,
          branchId: branch1Id,
          leadId,
          trialType: 'FREE_TRIAL',
          assignedStaffUserId: trainerUserId,
          scheduledStartIso: startTrial,
          durationMinutes: 60,
          issueTemporaryPass: true,
        },
      },
    );
    expect(trialRes.status).toBe(201);
    expect(trialRes.body.temporaryPassCode).toMatch(/^TRIAL-/);

    const compTrial = await api<{ status: string }>(
      'PATCH',
      `/owner/organizations/${orgId}/crm/trials/${trialRes.body.id}/status`,
      { token: recToken, body: { status: 'COMPLETED', notes: 'Loved equipment floor' } },
    );
    expect(compTrial.status).toBe(200);
    expect(compTrial.body.status).toBe('COMPLETED');

    // Step 3: Create Non-Posting ₹6,000 Quotation -> PDF Verify -> Accept (Zero GL!)
    const quoteRes = await api<{
      id: string;
      quotationNumber: string;
      grandTotal: { amountDecimal: string };
      status: string;
    }>('POST', `/owner/organizations/${orgId}/crm/quotations`, {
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
    expect(quoteRes.status).toBe(201);
    expect(quoteRes.body.quotationNumber).toMatch(/^QT-/);
    expect(quoteRes.body.grandTotal.amountDecimal).toBe('6000.00');

    // Assert zero GL side-effect from Quotation!
    expect(await getAccountBal('1100')).toBe('0.00');
    expect(await getAccountBal('2110')).toBe('0.00');
    expect(await getAccountBal('4010')).toBe('0.00');

    // Independent PDFKit Quotation Verification (%PDF- + pdf-parse readable text)
    const pdfRes = await api('GET', `/owner/organizations/${orgId}/crm/quotations/${quoteRes.body.id}/pdf`, {
      token: recToken,
    });
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    const parsedPdf = parsePdfIndependently(pdfRes.buf);
    expect(parsedPdf.total).toBeGreaterThanOrEqual(1);
    expect(parsedPdf.text).toContain(quoteRes.body.quotationNumber);
    expect(parsedPdf.text).toContain('6000.00');

    const accQuote = await api<{ status: string }>(
      'POST',
      `/owner/organizations/${orgId}/crm/quotations/${quoteRes.body.id}/accept`,
      { token: recToken },
    );
    expect(accQuote.status).toBe(201);
    expect(accQuote.body.status).toBe('ACCEPTED');

    // Step 4: Guided Lead Conversion (Customer + Contract + Posted Invoice, ₹0 paid so AR=6000, Deferred=6000)
    const convKey = `conv-s9-${Date.now()}`;
    const convRes = await api<{
      idempotentReplay: boolean;
      conversion: {
        customerId: string;
        membershipContractId: string;
        invoiceId: string;
        status: string;
        commercialAmount: { amountDecimal: string };
      };
    }>('POST', `/owner/organizations/${orgId}/crm/leads/${leadId}/convert`, {
      token: mgrToken,
      body: {
        idempotencyKey: convKey,
        legalEntityId: entityId,
        branchId: branch1Id,
        quotationId: quoteRes.body.id,
        conversionKind: 'MEMBERSHIP',
        membershipPlanId: planId,
        startDate: todayIso,
        postInvoice: true,
      },
    });
    expect(convRes.status).toBe(200);
    expect(convRes.body.idempotentReplay).toBe(false);
    expect(convRes.body.conversion.commercialAmount.amountDecimal).toBe('6000.00');

    // Replay conversion idempotency key -> exact replay, zero duplicates
    const convDup = await api<{ idempotentReplay: boolean; conversion: { invoiceId: string } }>(
      'POST',
      `/owner/organizations/${orgId}/crm/leads/${leadId}/convert`,
      {
        token: mgrToken,
        body: {
          idempotencyKey: convKey,
          legalEntityId: entityId,
          branchId: branch1Id,
          conversionKind: 'MEMBERSHIP',
          membershipPlanId: planId,
          startDate: todayIso,
        },
      },
    );
    expect(convDup.status).toBe(200);
    expect(convDup.body.idempotentReplay).toBe(true);
    expect(convDup.body.conversion.invoiceId).toBe(convRes.body.conversion.invoiceId);

    // Check Step 4 Accounting State: AR=6000, Deferred=6000, Bank=0, Rev=0
    expect(await getAccountBal('1100')).toBe('6000.00');
    expect(await getAccountBal('2110')).toBe('6000.00');
    expect(await getAccountBal('1020')).toBe('0.00');
    expect(await getAccountBal('4010')).toBe('0.00');

    // Step 5: Record Partial Payment ₹4,000.00 -> AR=2000, Bank=4000
    const pay1 = await api('POST', `/owner/organizations/${orgId}/finance/payments`, {
      token: ownerToken,
      body: {
        legalEntityId: entityId,
        branchId: branch1Id,
        customerId: convRes.body.conversion.customerId,
        financialAccountId: bank1020Id,
        paymentMethod: 'UPI',
        paymentDate: todayIso,
        amountPaiseStr: '400000',
        verifyImmediately: true,
        idempotencyKey: `pay1-${leadId}`,
        allocations: [{ invoiceId: convRes.body.conversion.invoiceId, amountPaiseStr: '400000' }],
      },
    });
    expect(pay1.status).toBe(201);
    expect(await getAccountBal('1100')).toBe('2000.00');
    expect(await getAccountBal('1020')).toBe('4000.00');

    // Step 6: Record Final Payment ₹2,000.00 -> AR=0, Bank=6000
    const pay2 = await api('POST', `/owner/organizations/${orgId}/finance/payments`, {
      token: ownerToken,
      body: {
        legalEntityId: entityId,
        branchId: branch1Id,
        customerId: convRes.body.conversion.customerId,
        financialAccountId: bank1020Id,
        paymentMethod: 'UPI',
        paymentDate: todayIso,
        amountPaiseStr: '200000',
        verifyImmediately: true,
        idempotencyKey: `pay2-${leadId}`,
        allocations: [{ invoiceId: convRes.body.conversion.invoiceId, amountPaiseStr: '200000' }],
      },
    });
    expect(pay2.status).toBe(201);
    expect(await getAccountBal('1100')).toBe('0.00');
    expect(await getAccountBal('1020')).toBe('6000.00');

    // Step 7: Run Month 1 Revenue Recognition -> 4010 Revenue = 2000.00, 2110 Deferred = 4000.00
    const revRec = await api('POST', `/owner/organizations/${orgId}/finance/revenue-schedules/recognize`, {
      token: ownerToken,
      body: { legalEntityId: entityId, upToDate: todayIso },
    });
    expect(revRec.status).toBe(201);
    expect(await getAccountBal('4010')).toBe('2000.00');
    expect(await getAccountBal('2110')).toBe('4000.00');

    // Balanced Trial Balance & Balance Sheet proof
    const tb = await api<{ isBalanced: boolean }>(
      'GET',
      `/owner/organizations/${orgId}/accounting/reports/trial-balance?legalEntityId=${entityId}`,
      { token: ownerToken },
    );
    expect(tb.body.isBalanced).toBe(true);
    const bs = await api<{ isBalanced: boolean }>(
      'GET',
      `/owner/organizations/${orgId}/accounting/reports/balance-sheet?legalEntityId=${entityId}`,
      { token: ownerToken },
    );
    expect(bs.body.isBalanced).toBe(true);

    // Check Live Dashboard Overview CRM KPI slots
    const ov = await api<{ phase: number; kpiSlots: Array<{ key: string; status: string; value: string }> }>(
      'GET',
      `/owner/organizations/${orgId}/overview`,
      { token: ownerToken },
    );
    expect(ov.status).toBe(200);
    expect(ov.body.phase).toBeGreaterThanOrEqual(5);
    const newLeadsSlot = ov.body.kpiSlots.find((s) => s.key === 'new_leads');
    expect(newLeadsSlot?.status).toBe('LIVE');
  });

  it('Scenario B: Household Shared-Phone Protection, Merge Approval, Discount RBAC, Trial Conflict, Opt-Out, Lid/IG, Round-Robin SLA, CSV & Tenant Isolation', async () => {
    const todayIso = new Date().toISOString().slice(0, 10);

    // 1. Household safety: Anita & Vikram share phone +919840055566 -> NEVER auto-merged
    const leadA = await api<{
      lead: { id: string; contactId: string };
      duplicateScan: { candidates: unknown[] };
    }>('POST', `/owner/organizations/${orgId}/crm/leads`, {
      token: recToken,
      body: {
        branchId: branch1Id,
        fullName: 'Anita Rao',
        phone: '+919840055566',
        source: 'WALK_IN',
        estimatedValuePaiseStr: '500000',
      },
    });
    expect(leadA.status).toBe(201);

    const leadB = await api<{
      lead: { id: string; contactId: string };
      duplicateScan: {
        candidates: Array<{ entityType: string; matchReason: string }>;
        requiresHumanApproval: boolean;
        householdWarning: string | null;
      };
    }>('POST', `/owner/organizations/${orgId}/crm/leads`, {
      token: recToken,
      body: {
        branchId: branch1Id,
        fullName: 'Vikram Rao',
        phone: '+919840055566',
        source: 'WALK_IN',
      },
    });
    expect(leadB.status).toBe(201);
    expect(leadB.body.lead.contactId).not.toBe(leadA.body.lead.contactId);
    expect(leadB.body.duplicateScan.requiresHumanApproval).toBe(true);
    expect(leadB.body.duplicateScan.householdWarning).toContain('never auto-merged');

    // Link household relationship
    const rel = await api(
      'POST',
      `/owner/organizations/${orgId}/crm/contacts/${leadA.body.lead.contactId}/relationships`,
      {
        token: recToken,
        body: { relatedContactId: leadB.body.lead.contactId, relationLabel: 'SPOUSE' },
      },
    );
    expect(rel.status).toBe(201);

    // Merge permission blocked for Trainer (403) & allowed for Owner/Manager
    const trainerMerge = await api('POST', `/owner/organizations/${orgId}/crm/contacts/merge`, {
      token: trainerToken,
      body: {
        primaryId: leadA.body.lead.contactId,
        secondaryId: leadB.body.lead.contactId,
        reason: 'Unauthorized test',
      },
    });
    expect(trainerMerge.status).toBe(403);

    // Create actual accidental duplicate contact & merge with approval
    const dupC = await api<{ contact: { id: string } }>('POST', `/owner/organizations/${orgId}/crm/contacts`, {
      token: recToken,
      body: { branchId: branch1Id, fullName: 'Anita Duplicate', phone: '9840055566' },
    });
    expect(dupC.status).toBe(201);
    const mergeOk = await api<{ mergedSecondary: { status: string } }>(
      'POST',
      `/owner/organizations/${orgId}/crm/contacts/merge`,
      {
        token: ownerToken,
        body: {
          primaryId: leadA.body.lead.contactId,
          secondaryId: dupC.body.contact.id,
          reason: 'Confirmed duplicate entry of Anita Rao',
        },
      },
    );
    expect(mergeOk.status).toBe(201);
    expect(mergeOk.body.mergedSecondary.status).toBe('MERGED');

    // 2. Discounted Quotation requires DISCOUNT_APPROVE (SALES_RECEPTION lacks DISCOUNT_APPROVE -> 403, Owner succeeds)
    const discQuote = await api<{ id: string; discountRequiresApproval: boolean }>(
      'POST',
      `/owner/organizations/${orgId}/crm/quotations`,
      {
        token: recToken,
        body: {
          legalEntityId: entityId,
          branchId: branch1Id,
          leadId: leadA.body.lead.id,
          contactId: leadA.body.lead.contactId,
          issueDate: todayIso,
          expiryDate: todayIso,
          lines: [
            {
              itemType: 'CUSTOM_SERVICE',
              description: 'Annual Gold Custom Offer',
              quantity: '1',
              unitPricePaiseStr: '1200000',
              discountPaiseStr: '200000',
            },
          ],
        },
      },
    );
    expect(discQuote.status).toBe(201);
    expect(discQuote.body.discountRequiresApproval).toBe(true);

    const recApprove = await api(
      'POST',
      `/owner/organizations/${orgId}/crm/quotations/${discQuote.body.id}/approve`,
      { token: recToken },
    );
    expect(recApprove.status).toBe(403);

    const mgrApprove = await api<{ status: string }>(
      'POST',
      `/owner/organizations/${orgId}/crm/quotations/${discQuote.body.id}/approve`,
      { token: mgrToken },
    );
    expect(mgrApprove.status).toBe(201);
    expect(mgrApprove.body.status).toBe('APPROVED');

    // 3. Trial double-booking prevention for same trainer
    const conflictTime = new Date(Date.now() + 26 * 3600 * 1000).toISOString();
    const t1 = await api('POST', `/owner/organizations/${orgId}/crm/trials`, {
      token: recToken,
      body: {
        legalEntityId: entityId,
        branchId: branch1Id,
        leadId: leadA.body.lead.id,
        trialType: 'PT_CONSULTATION',
        assignedStaffUserId: trainerUserId,
        scheduledStartIso: conflictTime,
        durationMinutes: 60,
      },
    });
    expect(t1.status).toBe(201);
    const t2Conflict = await api('POST', `/owner/organizations/${orgId}/crm/trials`, {
      token: recToken,
      body: {
        legalEntityId: entityId,
        branchId: branch1Id,
        leadId: leadB.body.lead.id,
        trialType: 'FREE_TRIAL',
        assignedStaffUserId: trainerUserId,
        scheduledStartIso: conflictTime,
        durationMinutes: 60,
      },
    });
    expect(t2Conflict.status).toBe(409);

    // 4. OpenWA @lid & Instagram @handle & STOP Opt-Out & Ambiguous Gibberish review queue
    const lidEv = await api<{ isSimulated: boolean; contactId: string; leadId: string }>(
      'POST',
      `/owner/organizations/${orgId}/crm/comms/simulate-inbound`,
      {
        token: recToken,
        body: {
          channel: 'WHATSAPP_MOCK',
          branchId: branch1Id,
          channelAccountId: 'wa-sandbox',
          providerEventId: `lid-${Date.now()}`,
          senderRawId: '9988776655@lid',
          bodyText: 'STOP messages unsubscribe me immediately',
        },
      },
    );
    expect(lidEv.status).toBe(201);
    const c360 = await api<{ contact: { displayPhone: string | null }; consent: { globalOptOut: boolean; promotionalOptIn: boolean } }>(
      'GET',
      `/owner/organizations/${orgId}/crm/contacts/${lidEv.body.contactId}`,
      { token: recToken },
    );
    expect(c360.status).toBe(200);
    expect(c360.body.contact.displayPhone).toBeNull();
    expect(c360.body.consent.globalOptOut).toBe(true);
    expect(c360.body.consent.promotionalOptIn).toBe(false);

    const igGib = await api<{
      classification: { id: string; reviewRequired: boolean; detectedIntent: string };
    }>('POST', `/owner/organizations/${orgId}/crm/comms/simulate-inbound`, {
      token: recToken,
      body: {
        channel: 'INSTAGRAM_MOCK',
        branchId: branch1Id,
        channelAccountId: 'ig-sandbox',
        providerEventId: `ig-${Date.now()}`,
        senderRawId: '@chennai_fitness_bro',
        bodyText: 'qqqzzz 1234 ???',
      },
    });
    expect(igGib.status).toBe(201);
    expect(igGib.body.classification.reviewRequired).toBe(true);
    expect(igGib.body.classification.detectedIntent).toBe('UNCLASSIFIED');

    const ovCls = await api<{ reviewRequired: boolean; detectedIntent: string }>(
      'POST',
      `/owner/organizations/${orgId}/crm/classification/${igGib.body.classification.id}/override`,
      { token: recToken, body: { detectedIntent: 'MEMBERSHIP_PRICING' } },
    );
    expect(ovCls.status).toBe(201);
    expect(ovCls.body.reviewRequired).toBe(false);
    expect(ovCls.body.detectedIntent).toBe('MEMBERSHIP_PRICING');

    // 5. Round-robin Assignment Rule + CSV Formula Injection Safety + Idempotency
    const rrRule = await api('POST', `/owner/organizations/${orgId}/crm/assignment-rules`, {
      token: ownerToken,
      body: {
        branchId: branch1Id,
        name: 'Branch1 Rotation',
        strategy: 'ROUND_ROBIN',
        eligibleUserIds: [recUserId, mgrUserId],
      },
    });
    expect(rrRule.status).toBe(201);

    const rr1 = await api<{ lead: { assignedToUserId: string } }>('POST', `/owner/organizations/${orgId}/crm/leads`, {
      token: recToken,
      body: { branchId: branch1Id, fullName: 'RR One', phone: '9840077001', autoAssign: true },
    });
    const rr2 = await api<{ lead: { assignedToUserId: string } }>('POST', `/owner/organizations/${orgId}/crm/leads`, {
      token: recToken,
      body: { branchId: branch1Id, fullName: 'RR Two', phone: '9840077002', autoAssign: true },
    });
    expect(rr1.body.lead.assignedToUserId).toBe(recUserId);
    expect(rr2.body.lead.assignedToUserId).toBe(mgrUserId);

    const csvPayload = {
      branchId: branch1Id,
      fileName: 'walkins.csv',
      csvText: 'fullName,phone,notes\n=CMD(calc),9840088001,+1+1 test formula',
    };
    const imp1 = await api<{ createdCount: number; idempotentReplay: boolean }>(
      'POST',
      `/owner/organizations/${orgId}/crm/import/csv`,
      { token: mgrToken, body: csvPayload },
    );
    expect(imp1.status).toBe(201);
    expect(imp1.body.createdCount).toBe(1);
    const impDup = await api<{ idempotentReplay: boolean }>(
      'POST',
      `/owner/organizations/${orgId}/crm/import/csv`,
      { token: mgrToken, body: csvPayload },
    );
    expect(impDup.body.idempotentReplay).toBe(true);

    const csvExp = await api('GET', `/owner/organizations/${orgId}/crm/export/leads.csv?branchId=${branch1Id}`, {
      token: mgrToken,
    });
    expect(csvExp.status).toBe(200);
    expect(csvExp.text).toContain("'=CMD(calc)");

    // 6. Reports Isolation Disclosure & Weighted Forecast Check
    const rpt = await api<{
      forecastVsActual: {
        disclosure: string;
        unweightedOpenPipeline: { amountDecimal: string };
        actualPostedGlRevenueThisMonth: { amountDecimal: string };
      };
    }>('GET', `/owner/organizations/${orgId}/crm/reports/summary?branchId=${branch1Id}`, {
      token: mgrToken,
    });
    expect(rpt.status).toBe(200);
    expect(rpt.body.forecastVsActual.disclosure).toContain('NOT affect Accounting GL revenue');
    expect(rpt.body.forecastVsActual.actualPostedGlRevenueThisMonth.amountDecimal).toBe('2000.00');

    // 7. Cross-org, Cross-branch, Member & Trainer RBAC Isolation
    expect(
      (await api('GET', `/owner/organizations/${orgId}/crm/leads`, { token: ownerBToken })).status,
    ).toBe(403);
    expect(
      (await api('GET', `/owner/organizations/${orgBId}/crm/leads`, { token: ownerToken })).status,
    ).toBe(403);
    expect(
      (await api('GET', `/owner/organizations/${orgId}/crm/leads?branchId=${branch2Id}`, { token: recToken })).status,
    ).toBe(403);
    expect(
      (await api('GET', `/owner/organizations/${orgId}/crm/leads`, { token: trainerToken })).status,
    ).toBe(403);
    expect(
      (await api('GET', `/owner/organizations/${orgId}/crm/leads`, { token: clientToken })).status,
    ).toBe(403);
  });
});
