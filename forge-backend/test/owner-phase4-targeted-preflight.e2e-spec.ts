import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { execFileSync } from 'child_process';
import * as jsQRMod from 'jsqr';
import { PNG } from 'pngjs';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

const jsQR = jsQRMod.default ?? (jsQRMod as unknown as typeof jsQRMod.default);

jest.setTimeout(60000);

interface ResWrap<T = Record<string, unknown>> {
  status: number;
  body: T;
  text: string;
  buf: Buffer;
}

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

function decodeQrModules(modules: number[][], scale = 6, margin = 4): string {
  const n = modules.length;
  const dim = (n + margin * 2) * scale;
  const data = new Uint8ClampedArray(dim * dim * 4);
  for (let y = 0; y < dim; y++) {
    for (let x = 0; x < dim; x++) {
      const mr = Math.floor(y / scale) - margin;
      const mc = Math.floor(x / scale) - margin;
      const dark = mr >= 0 && mr < n && mc >= 0 && mc < n && modules[mr][mc] === 1;
      const v = dark ? 0 : 255;
      const idx = (y * dim + x) * 4;
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = v;
      data[idx + 3] = 255;
    }
  }
  const decoded = jsQR(data, dim, dim);
  if (!decoded) {
    throw new Error('jsQR failed to decode generated QR module matrix');
  }
  return decoded.data;
}

describe('Phase 4 Targeted Pre-Flight — 4.1 QR Concurrency/Replay, 4.2 Financials/PostingRules, 4.3 PDF/QR Decode (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;

  let ownerToken: string;
  let ownerBToken: string;
  let recToken: string;
  let trainerToken: string;
  let trainerUserId: string;

  let orgId: string;
  let orgBId: string;
  let entityId: string;
  let branch1Id: string;
  let branch2Id: string;
  let bank1020Id: string;
  let fyId: string;
  let lockedPeriodId: string;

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

  beforeAll(async () => {
    if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.includes('forge_test')) {
      throw new Error(
        `Refusing to run targeted pre-flight outside forge_test (got ${process.env.DATABASE_URL})`,
      );
    }
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'owner-phase4-targeted-preflight-secret-32';
    process.env.ENABLE_PHASE2_WORKSPACES = 'true';
    process.env.ENABLE_OWNER_CONSOLE = 'true';
    process.env.ENABLE_OPENWA_LIVE = 'false';
    process.env.PRIVATE_UPLOADS_DIR = '.private_uploads_test';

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
    const tag = `tpf_${Date.now()}`;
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

    const [ownerA, ownerB, rec, trn] = await Promise.all([
      mkUser('pfOwnerA', 'OWNER'),
      mkUser('pfOwnerB', 'OWNER'),
      mkUser('pfRecA', 'CLIENT'),
      mkUser('pfCoachA', 'TRAINER'),
    ]);
    ownerToken = ownerA.token;
    ownerBToken = ownerB.token;
    recToken = rec.token;
    trainerToken = trn.token;
    trainerUserId = trn.id;

    const orgRes = await api<{
      organization: { id: string };
      legalEntity: { id: string };
      branch: { id: string };
    }>('POST', '/owner/organizations', {
      token: ownerToken,
      body: {
        name: `PreFlight Target Gym ${tag}`,
        legalBusinessName: `PreFlight Target Pvt Ltd ${tag}`,
        initialBranchCode: 'PFB1',
        initialBranchName: 'PreFlight Branch One',
        fiscalYearStartMonth: 4,
      },
    });
    expect(orgRes.status).toBe(201);
    orgId = orgRes.body.organization.id;
    entityId = orgRes.body.legalEntity.id;
    branch1Id = orgRes.body.branch.id;

    const br2 = await api<{ id: string }>('POST', `/owner/organizations/${orgId}/branches`, {
      token: ownerToken,
      body: { legalEntityId: entityId, code: 'PFB2', name: 'PreFlight Branch Two' },
    });
    expect(br2.status).toBe(201);
    branch2Id = br2.body.id;

    const orgBRes = await api<{ organization: { id: string } }>('POST', '/owner/organizations', {
      token: ownerBToken,
      body: { name: `Rival PreFlight ${tag}`, initialBranchCode: 'RIV1', initialBranchName: 'Rival Br' },
    });
    expect(orgBRes.status).toBe(201);
    orgBId = orgBRes.body.organization.id;

    await api('POST', `/owner/organizations/${orgId}/memberships`, {
      token: ownerToken,
      body: { email: rec.email, role: 'SALES_RECEPTION', scopeMode: 'SELECTED_BRANCHES', branchIds: [branch1Id] },
    });
    await api('POST', `/owner/organizations/${orgId}/memberships`, {
      token: ownerToken,
      body: { email: trn.email, role: 'TRAINER', scopeMode: 'SELECTED_BRANCHES', branchIds: [branch1Id] },
    });

    await api('POST', `/owner/organizations/${orgId}/accounting/initialize`, {
      token: ownerToken,
      body: { legalEntityId: entityId },
    });

    const banks = await api<{ accounts: Array<{ id: string; glAccountCode: string }> }>(
      'GET',
      `/owner/organizations/${orgId}/finance/banking/accounts?legalEntityId=${entityId}`,
      { token: ownerToken },
    );
    bank1020Id = banks.body.accounts.find((b) => b.glAccountCode === '1020')!.id;

    await api('PATCH', `/owner/organizations/${orgId}/finance/banking/accounts/${bank1020Id}`, {
      token: ownerToken,
      body: { upiId: 'forge.preflight@okicici', upiPayeeName: 'PreFlight Target Gym' },
    });

    const fys = await api<{
      fiscalYears: Array<{ id: string; startDate: string; periods: Array<{ id: string; startDate: string }> }>;
    }>('GET', `/owner/organizations/${orgId}/accounting/fiscal-years?legalEntityId=${entityId}`, {
      token: ownerToken,
    });
    let fy = fys.body.fiscalYears.find((f) => f.startDate.startsWith('2026'));
    if (!fy) {
      const mkFy = await api<{ id: string }>('POST', `/owner/organizations/${orgId}/accounting/fiscal-years`, {
        token: ownerToken,
        body: {
          legalEntityId: entityId,
          code: `FY26_${tag.slice(-4)}`,
          name: 'FY 2026-27',
          startDate: '2026-04-01',
          endDate: '2027-03-31',
        },
      });
      expect(mkFy.status).toBe(201);
      const refetched = await api<{ fiscalYears: typeof fys.body.fiscalYears }>(
        'GET',
        `/owner/organizations/${orgId}/accounting/fiscal-years?legalEntityId=${entityId}`,
        { token: ownerToken },
      );
      fy = refetched.body.fiscalYears.find((f) => f.id === mkFy.body.id)!;
    }
    fyId = fy.id;
    lockedPeriodId = fy.periods[0].id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('4.1 Secure QR Access: fresh concurrent race (1 checkin, +1 occupancy), replay, revoked, expired, unauthorized branch, cross-org', async () => {
    const cust = await api<{ customer: { id: string } }>('POST', `/owner/organizations/${orgId}/finance/customers`, {
      token: ownerToken,
      body: { homeBranchId: branch1Id, fullName: 'QR Concurrency Member', phone: '+919840077101' },
    });
    const customerId = cust.body.customer.id;

    const plan = await api<{ id: string }>('POST', `/owner/organizations/${orgId}/finance/membership-plans`, {
      token: ownerToken,
      body: {
        legalEntityId: entityId,
        code: `B1ONLY_${Date.now().toString().slice(-4)}`,
        name: 'Branch 1 Restricted Plan',
        planKind: 'QUARTERLY',
        durationDays: 90,
        durationMonths: 3,
        pricePaiseStr: '600000',
        recognitionPolicy: 'MONTHLY_PRORATED',
      },
    });
    // Restrict plan exclusively to branch1Id
    const b1Override = await api('POST', `/owner/organizations/${orgId}/membership-plans/${plan.body.id}/branches`, {
      token: ownerToken,
      body: { branchId: branch1Id, isEnabled: true },
    });
    expect(b1Override.status).toBe(201);

    const todayIso = new Date().toISOString().slice(0, 10);
    const ctr = await api<{ contract: { id: string }; draftInvoice: { id: string } }>(
      'POST',
      `/owner/organizations/${orgId}/finance/membership-contracts`,
      {
        token: ownerToken,
        body: {
          legalEntityId: entityId,
          branchId: branch1Id,
          customerId,
          planId: plan.body.id,
          startDate: todayIso,
          createDraftInvoice: true,
        },
      },
    );
    await api('POST', `/owner/organizations/${orgId}/finance/invoices/${ctr.body.draftInvoice.id}/post`, { token: ownerToken });
    await api('POST', `/owner/organizations/${orgId}/finance/payments`, {
      token: ownerToken,
      body: {
        legalEntityId: entityId,
        branchId: branch1Id,
        customerId,
        financialAccountId: bank1020Id,
        paymentMethod: 'UPI',
        paymentDate: todayIso,
        amountPaiseStr: '600000',
        verifyImmediately: true,
        verificationMethod: 'UTR_MATCH',
        allocations: [{ invoiceId: ctr.body.draftInvoice.id, amountPaiseStr: '600000' }],
      },
    });

    // Issue fresh token #1 -> race TWO concurrent check-ins with identical fresh token
    const tok1 = await api<{ tokenId: string; qrPayload: string }>(
      'POST',
      `/owner/organizations/${orgId}/customers/${customerId}/access-token`,
      { token: ownerToken, body: { branchId: branch1Id, ttlMinutes: 5 } },
    );
    expect(tok1.status).toBe(201);

    const [raceA, raceB] = await Promise.all([
      api<{ allowed: boolean; checkin?: { id: string } }>(
        'POST',
        `/owner/organizations/${orgId}/attendance/check-in/qr`,
        { token: recToken, body: { branchId: branch1Id, qrPayload: tok1.body.qrPayload } },
      ),
      api<{ allowed: boolean; checkin?: { id: string } }>(
        'POST',
        `/owner/organizations/${orgId}/attendance/check-in/qr`,
        { token: recToken, body: { branchId: branch1Id, qrPayload: tok1.body.qrPayload } },
      ),
    ]);
    expect([raceA.status, raceB.status].sort()).toEqual([201, 409]);
    const winner = raceA.status === 201 ? raceA : raceB;
    expect(winner.body.allowed).toBe(true);

    const persistedCount = await prisma.memberAttendanceCheckin.count({
      where: { organizationId: orgId, customerId },
    });
    expect(persistedCount).toBe(1);

    const attAfterConcurrent = await api<{ summary: { estimatedCurrentOccupancy: number } }>(
      'GET',
      `/owner/organizations/${orgId}/attendance?branchId=${branch1Id}`,
      { token: ownerToken },
    );
    expect(attAfterConcurrent.body.summary.estimatedCurrentOccupancy).toBe(1);

    // Check out -> occupancy drops to 0; replaying USED token post-checkout MUST still reject (409)!
    await api('POST', `/owner/organizations/${orgId}/attendance/${winner.body.checkin!.id}/checkout`, {
      token: recToken,
    });
    const attAfterCheckout = await api<{ summary: { estimatedCurrentOccupancy: number } }>(
      'GET',
      `/owner/organizations/${orgId}/attendance?branchId=${branch1Id}`,
      { token: ownerToken },
    );
    expect(attAfterCheckout.body.summary.estimatedCurrentOccupancy).toBe(0);

    const replayPostCheckout = await api('POST', `/owner/organizations/${orgId}/attendance/check-in/qr`, {
      token: recToken,
      body: { branchId: branch1Id, qrPayload: tok1.body.qrPayload },
    });
    expect(replayPostCheckout.status).toBe(409);

    // Unauthorized staff branch (Reception only holds branch1Id) -> 403
    const tok2 = await api<{ tokenId: string; qrPayload: string }>(
      'POST',
      `/owner/organizations/${orgId}/customers/${customerId}/access-token`,
      { token: ownerToken, body: { branchId: branch1Id, ttlMinutes: 5 } },
    );
    const staffBranchDeny = await api('POST', `/owner/organizations/${orgId}/attendance/check-in/qr`, {
      token: recToken,
      body: { branchId: branch2Id, qrPayload: tok2.body.qrPayload },
    });
    expect(staffBranchDeny.status).toBe(403);

    // Cross-organization QR scan -> 404 (token does not exist in orgBId)
    const crossOrgScan = await api('POST', `/owner/organizations/${orgBId}/attendance/check-in/qr`, {
      token: ownerBToken,
      body: { branchId: branch1Id, qrPayload: tok2.body.qrPayload },
    });
    expect([403, 404]).toContain(crossOrgScan.status);

    // Plan-ineligible branch (Owner has all branches, scans branch1-only member at branch2) -> DENIED BRANCH_NOT_ELIGIBLE
    const planBranchDeny = await api<{ allowed: boolean; reasonCode: string }>(
      'POST',
      `/owner/organizations/${orgId}/attendance/check-in/qr`,
      { token: ownerToken, body: { branchId: branch2Id, qrPayload: tok2.body.qrPayload } },
    );
    expect(planBranchDeny.status).toBe(201);
    expect(planBranchDeny.body.allowed).toBe(false);
    expect(planBranchDeny.body.reasonCode).toBe('BRANCH_NOT_ELIGIBLE');

    // Revoked token test: issue tok3, then tok4 (revoking tok3), then scan tok3 -> DENIED TOKEN_REVOKED
    const tok3 = await api<{ tokenId: string; qrPayload: string }>(
      'POST',
      `/owner/organizations/${orgId}/customers/${customerId}/access-token`,
      { token: ownerToken, body: { branchId: branch1Id, ttlMinutes: 5 } },
    );
    const tok4 = await api<{ tokenId: string; qrPayload: string }>(
      'POST',
      `/owner/organizations/${orgId}/customers/${customerId}/access-token`,
      { token: ownerToken, body: { branchId: branch1Id, ttlMinutes: 5 } },
    );
    const revRes = await api<{ allowed: boolean; reasonCode: string }>(
      'POST',
      `/owner/organizations/${orgId}/attendance/check-in/qr`,
      { token: ownerToken, body: { branchId: branch1Id, qrPayload: tok3.body.qrPayload } },
    );
    expect(revRes.status).toBe(201);
    expect(revRes.body.allowed).toBe(false);
    expect(revRes.body.reasonCode).toBe('TOKEN_REVOKED');

    // Expired token test: expire tok4 -> DENIED TOKEN_EXPIRED
    await prisma.membershipAccessToken.update({
      where: { id: tok4.body.tokenId },
      data: { expiresAt: new Date(Date.now() - 60000) },
    });
    const expRes = await api<{ allowed: boolean; reasonCode: string }>(
      'POST',
      `/owner/organizations/${orgId}/attendance/check-in/qr`,
      { token: ownerToken, body: { branchId: branch1Id, qrPayload: tok4.body.qrPayload } },
    );
    expect(expRes.status).toBe(201);
    expect(expRes.body.allowed).toBe(false);
    expect(expRes.body.reasonCode).toBe('TOKEN_EXPIRED');
  });

  it('4.2 & 4.3 PostingRules Financial Verification (₹6k Membership + ₹10k 10-PT 3/10 Completed + Aging + Period Lock) & Multi-Page PDF / jsQR Decode', async () => {
    const [rules, acctRows] = await Promise.all([
      prisma.postingRule.findMany({ where: { legalEntityId: entityId } }),
      prisma.account.findMany({ where: { legalEntityId: entityId } }),
    ]);
    const ruleMap = new Map(rules.map((r) => [r.ruleCode, r]));
    const acctByCode = new Map(acctRows.map((a) => [a.code, a]));
    const ptDefRule = ruleMap.get('PT_DEFERRED_INVOICE')!;
    const ptDelivRule = ruleMap.get('PT_SESSION_DELIVERED')!;
    const revRecogRule = ruleMap.get('REV_REC_MEMBERSHIP')!;
    expect(ptDefRule).toBeTruthy();
    expect(ptDelivRule).toBeTruthy();
    expect(revRecogRule).toBeTruthy();
    const revRecogCreditAcct = acctByCode.get(revRecogRule.creditAccountCode)!;
    const ptDelivCreditAcct = acctByCode.get(ptDelivRule.creditAccountCode)!;
    const ptDefDebitAcct = acctByCode.get(ptDefRule.debitAccountCode)!;
    const ptDefCreditAcct = acctByCode.get(ptDefRule.creditAccountCode)!;

    const cust = await api<{ customer: { id: string } }>('POST', `/owner/organizations/${orgId}/finance/customers`, {
      token: ownerToken,
      body: {
        homeBranchId: branch1Id,
        fullName: 'Arjun Subramanian வணக்கம் नमस्ते — Long Name PreFlight Verification',
        phone: '+919840077202',
      },
    });
    const customerId = cust.body.customer.id;

    // 1) ₹6,000 3-Month Membership scenario
    const qtrPlan = await api<{ id: string }>('POST', `/owner/organizations/${orgId}/finance/membership-plans`, {
      token: ownerToken,
      body: {
        legalEntityId: entityId,
        code: `QTR6K_${Date.now().toString().slice(-4)}`,
        name: '3-Month Transformation Plan',
        planKind: 'QUARTERLY',
        durationDays: 90,
        durationMonths: 3,
        pricePaiseStr: '600000',
        recognitionPolicy: 'MONTHLY_PRORATED',
        allowPartialActivation: true,
      },
    });
    const qtrCtr = await api<{ contract: { id: string }; draftInvoice: { id: string } }>(
      'POST',
      `/owner/organizations/${orgId}/finance/membership-contracts`,
      {
        token: ownerToken,
        body: {
          legalEntityId: entityId,
          branchId: branch1Id,
          customerId,
          planId: qtrPlan.body.id,
          startDate: '2026-05-01',
          createDraftInvoice: true,
        },
      },
    );
    const inv6kId = qtrCtr.body.draftInvoice.id;
    await api('POST', `/owner/organizations/${orgId}/finance/invoices/${inv6kId}/post`, { token: ownerToken });

    // Verified UPI QR decoding via jsQR (before settlement)
    const upiRes = await api<{ invoiceNumber: string; qrModules: number[][] }>(
      'POST',
      `/owner/organizations/${orgId}/finance/invoices/${inv6kId}/upi-qr`,
      { token: ownerToken },
    );
    expect(upiRes.status).toBe(201);
    const decodedUpi = decodeQrModules(upiRes.body.qrModules);
    const parsedUpi = new URL(decodedUpi);
    expect(parsedUpi.protocol).toBe('upi:');
    expect(parsedUpi.searchParams.get('pa')).toBe('forge.preflight@okicici');
    expect(parsedUpi.searchParams.get('am')).toBe('6000.00');
    expect(parsedUpi.searchParams.get('tr')).toBe(upiRes.body.invoiceNumber);

    // Pay ₹4,000 on 2026-05-05, pay ₹2,000 on 2026-05-12
    await api('POST', `/owner/organizations/${orgId}/finance/payments`, {
      token: ownerToken,
      body: {
        legalEntityId: entityId,
        branchId: branch1Id,
        customerId,
        financialAccountId: bank1020Id,
        paymentMethod: 'UPI',
        paymentDate: '2026-05-05',
        amountPaiseStr: '400000',
        verifyImmediately: true,
        verificationMethod: 'UTR_MATCH',
        allocations: [{ invoiceId: inv6kId, amountPaiseStr: '400000' }],
      },
    });

    // Historical AR asOf 2026-05-06 -> ₹2,000 outstanding
    const ar0506 = await api<{ totalOutstanding: { amountPaiseStr: string } }>(
      'GET',
      `/owner/organizations/${orgId}/finance/debt/receivables?legalEntityId=${entityId}&asOf=2026-05-06`,
      { token: ownerToken },
    );
    expect(ar0506.body.totalOutstanding.amountPaiseStr).toBe('200000');

    await api('POST', `/owner/organizations/${orgId}/finance/payments`, {
      token: ownerToken,
      body: {
        legalEntityId: entityId,
        branchId: branch1Id,
        customerId,
        financialAccountId: bank1020Id,
        paymentMethod: 'CASH',
        paymentDate: '2026-05-12',
        amountPaiseStr: '200000',
        verifyImmediately: true,
        verificationMethod: 'CASH_DRAWER',
        allocations: [{ invoiceId: inv6kId, amountPaiseStr: '200000' }],
      },
    });
    const ar0515 = await api<{ totalOutstanding: { amountPaiseStr: string } }>(
      'GET',
      `/owner/organizations/${orgId}/finance/debt/receivables?legalEntityId=${entityId}&asOf=2026-05-15`,
      { token: ownerToken },
    );
    expect(ar0515.body.totalOutstanding.amountPaiseStr).toBe('0');

    // Recognize Month 1 (`2026-05-01` installment) -> ₹2,000 recognized vs ₹4,000 deferred!
    await api('POST', `/owner/organizations/${orgId}/finance/revenue-schedules/recognize`, {
      token: ownerToken,
      body: { legalEntityId: entityId, upToDate: '2026-05-15' },
    });
    const recogLines = await prisma.journalLine.aggregate({
      _sum: { creditPaise: true },
      where: {
        accountId: revRecogCreditAcct.id,
        journalEntry: { legalEntityId: entityId, status: 'POSTED' },
      },
    });
    expect(recogLines._sum.creditPaise).toBe(200000n);

    // 2) ₹10,000 10-Session PT Package -> Complete 3 Sessions -> ₹3,000 earned, ₹7,000 deferred, 7 credits, duplicate no-op
    const expCatList = await api<Array<{ id: string; code: string }>>(
      'GET',
      `/owner/organizations/${orgId}/finance/expenses/categories?legalEntityId=${entityId}`,
      { token: ownerToken },
    );
    expect(expCatList.status).toBe(200);
    const utilCatId = (expCatList.body.find((c) => c.code === 'RENT') ?? expCatList.body[0]).id;
    await api('POST', `/owner/organizations/${orgId}/finance/expenses`, {
      token: ownerToken,
      body: {
        legalEntityId: entityId,
        branchId: branch1Id,
        categoryId: utilCatId,
        payeeName: 'Utility Provider',
        isPaid: false,
        expenseDate: '2026-05-04',
        postingDate: '2026-05-04',
        dueDate: '2026-05-20',
        description: 'May Facility Expense AP Check',
        amountPaiseStr: '150000',
        submitAndPost: true,
      },
    });
    const ap0510 = await api<{ totalOutstanding: { amountPaiseStr: string } }>(
      'GET',
      `/owner/organizations/${orgId}/finance/debt/payables?legalEntityId=${entityId}&asOf=2026-05-10`,
      { token: ownerToken },
    );
    expect(ap0510.body.totalOutstanding.amountPaiseStr).toBe('150000');

    const ptPkg = await api<{ id: string }>('POST', `/owner/organizations/${orgId}/pt/packages`, {
      token: ownerToken,
      body: {
        legalEntityId: entityId,
        code: `PT10K_${Date.now().toString().slice(-4)}`,
        name: '10-Session Elite PT',
        totalSessions: 10,
        validityDays: 90,
        pricePaiseStr: '1000000',
      },
    });
    const ptBuy = await api<{ id: string }>('POST', `/owner/organizations/${orgId}/pt/packages/purchase`, {
      token: ownerToken,
      body: {
        legalEntityId: entityId,
        branchId: branch1Id,
        customerId,
        packageId: ptPkg.body.id,
        assignedTrainerUserId: trainerUserId,
        startDate: new Date().toISOString().slice(0, 10),
      },
    });
    expect(ptBuy.status).toBe(201);

    const tmr = new Date(Date.now() + 86400000);
    await api('POST', `/owner/organizations/${orgId}/pt/trainers/availability`, {
      token: ownerToken,
      body: {
        branchId: branch1Id,
        trainerUserId,
        dayOfWeek: tmr.getUTCDay(),
        startTimeMinutes: 300,
        endTimeMinutes: 900,
      },
    });

    let lastApptId = '';
    for (let s = 0; s < 3; s++) {
      const startIso = new Date(
        Date.UTC(tmr.getUTCFullYear(), tmr.getUTCMonth(), tmr.getUTCDate(), 6 + s, 0),
      ).toISOString();
      const endIso = new Date(
        Date.UTC(tmr.getUTCFullYear(), tmr.getUTCMonth(), tmr.getUTCDate(), 7 + s, 0),
      ).toISOString();
      const appt = await api<{ id: string }>('POST', `/owner/organizations/${orgId}/pt/appointments`, {
        token: ownerToken,
        body: {
          branchId: branch1Id,
          customerId,
          trainerUserId,
          packageContractId: ptBuy.body.id,
          scheduledStartIso: startIso,
          scheduledEndIso: endIso,
        },
      });
      expect(appt.status).toBe(201);
      lastApptId = appt.body.id;

      const comp = await api('POST', `/owner/organizations/${orgId}/pt/appointments/${appt.body.id}/complete`, {
        token: trainerToken,
        body: { outcome: 'COMPLETED', recognitionDate: '2026-05-15' },
      });
      expect(comp.status).toBe(201);
    }

    // Duplicate session completion produces 409 and ZERO additional GL postings
    const jeCountBeforeDup = await prisma.journalEntry.count({ where: { organizationId: orgId } });
    const dupComp = await api('POST', `/owner/organizations/${orgId}/pt/appointments/${lastApptId}/complete`, {
      token: trainerToken,
      body: { outcome: 'COMPLETED', recognitionDate: '2026-05-15' },
    });
    expect(dupComp.status).toBe(409);
    expect(await prisma.journalEntry.count({ where: { organizationId: orgId } })).toBe(jeCountBeforeDup);

    const ptLedger = await api<{
      availableSessions: number;
      recognizedRevenue: { amountPaiseStr: string };
      remainingDeferredLiability: { amountPaiseStr: string };
    }>('GET', `/owner/organizations/${orgId}/pt/contracts/${ptBuy.body.id}/ledger`, { token: ownerToken });
    expect(ptLedger.body.availableSessions).toBe(7);
    expect(ptLedger.body.recognizedRevenue.amountPaiseStr).toBe('300000');
    expect(ptLedger.body.remainingDeferredLiability.amountPaiseStr).toBe('700000');

    const ptRevSum = await prisma.journalLine.aggregate({
      _sum: { creditPaise: true },
      where: {
        accountId: ptDelivCreditAcct.id,
        journalEntry: { legalEntityId: entityId, status: 'POSTED' },
      },
    });
    expect(ptRevSum._sum.creditPaise).toBe(300000n);

    // 3) Period lock + reversal guard (`2026-04-*` lockedPeriodId)
    const lockApril = await api(
      'POST',
      `/owner/organizations/${orgId}/accounting/fiscal-periods/${lockedPeriodId}/lock`,
      { token: ownerToken },
    );
    expect(lockApril.status).toBe(201);
    const lockedJv = await api('POST', `/owner/organizations/${orgId}/accounting/journals`, {
      token: ownerToken,
      body: {
        legalEntityId: entityId,
        branchId: branch1Id,
        postingDate: '2026-04-10',
        description: 'Blocked Locked April Entry',
        lines: [
          { accountId: ptDefDebitAcct.id, branchId: branch1Id, debitPaiseStr: '1000', creditPaiseStr: '0' },
          { accountId: ptDefCreditAcct.id, branchId: branch1Id, debitPaiseStr: '0', creditPaiseStr: '1000' },
        ],
      },
    });
    expect([400, 403, 409, 422]).toContain(lockedJv.status);

    // 4) 4.3 Multi-line Multi-page HTTP Invoice PDF parsed independently via pdf-parse
    const multiLines = Array.from({ length: 26 }, (_, idx) => ({
      description: `Line Item #${idx + 1}: Multi-Page Equipment & Coaching Assessment ${idx + 1}`,
      accountId: ptDelivCreditAcct.id,
      quantity: '1',
      unitPricePaiseStr: '10000',
    }));
    const bigInv = await api<{ invoice: { id: string; invoiceNumber: string; draftNumber: string } }>(
      'POST',
      `/owner/organizations/${orgId}/finance/invoices`,
      {
        token: ownerToken,
        body: {
          legalEntityId: entityId,
          branchId: branch1Id,
          customerId,
          invoiceType: 'CUSTOM_SERVICE',
          issueDate: '2026-05-15',
          dueDate: '2026-05-20',
          postImmediately: true,
          lines: multiLines,
        },
      },
    );
    expect(bigInv.status).toBe(201);
    const invPdfRes = await api(
      'GET',
      `/owner/organizations/${orgId}/finance/invoices/${bigInv.body.invoice.id}/pdf`,
      { token: ownerToken },
    );
    expect(invPdfRes.status).toBe(200);
    const parsedPdf = parsePdfIndependently(invPdfRes.buf);
    expect(parsedPdf.total).toBeGreaterThanOrEqual(2);
    expect(parsedPdf.text).toContain(bigInv.body.invoice.invoiceNumber);
    expect(parsedPdf.text).toContain('வணக்கம்');
    expect(parsedPdf.text).toContain('नमस्ते');
    expect(parsedPdf.text).toContain('Line Item #1:');
    expect(parsedPdf.text).toContain('Line Item #26:');
    expect(parsedPdf.text).toContain('Grand Total INR 2600.00');
    expect(parsedPdf.text).toContain('Balance Due INR 2600.00');
  });
});
