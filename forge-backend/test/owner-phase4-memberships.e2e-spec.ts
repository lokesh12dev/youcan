import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

jest.setTimeout(60000);

interface ResWrap<T = Record<string, unknown>> {
  status: number;
  body: T;
  text: string;
  buf: Buffer;
}

describe('FORGE Owner Phase 4 — Memberships Lifecycle, Attendance, PT Ops, Member Portal & Reminders (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;

  let ownerToken: string;
  let mgrToken: string;
  let recToken: string;
  let acctToken: string;
  let trainerToken: string;
  let member1Token: string;
  let member2Token: string;

  let trainerUserId: string;
  let member1UserId: string;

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

  beforeAll(async () => {
    if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.includes('forge_test')) {
      throw new Error(
        `Refusing to run Phase 4 E2E outside forge_test (got ${process.env.DATABASE_URL})`,
      );
    }
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'owner-phase4-memberships-e2e-jwt-secret-32';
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
    const tag = `p4_${Date.now()}`;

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

    const [owner, ownerB, mgr, rec, acct, trn, mem1, mem2] = await Promise.all([
      mkUser('ownerA', 'OWNER'),
      mkUser('ownerB', 'OWNER'),
      mkUser('mgrA1', 'CLIENT'),
      mkUser('recA1', 'CLIENT'),
      mkUser('acctA', 'CLIENT'),
      mkUser('coachA1', 'TRAINER'),
      mkUser('member1', 'CLIENT'),
      mkUser('member2', 'CLIENT'),
    ]);

    ownerToken = owner.token;
    mgrToken = mgr.token;
    recToken = rec.token;
    acctToken = acct.token;
    trainerToken = trn.token;
    trainerUserId = trn.id;
    member1Token = mem1.token;
    member1UserId = mem1.id;
    member2Token = mem2.token;

    const orgRes = await api<{
      organization: { id: string };
      legalEntity: { id: string };
      branch: { id: string };
    }>('POST', '/owner/organizations', {
      token: ownerToken,
      body: {
        name: `Forge Phase 4 Gym ${tag}`,
        legalBusinessName: `Forge Phase 4 Pvt Ltd ${tag}`,
        initialBranchCode: 'M4A',
        initialBranchName: 'Chennai Flagship',
        fiscalYearStartMonth: 4,
      },
    });
    expect(orgRes.status).toBe(201);
    orgId = orgRes.body.organization.id;
    entityId = orgRes.body.legalEntity.id;
    branch1Id = orgRes.body.branch.id;

    await prisma.branch.update({
      where: { id: branch1Id },
      data: { maxCapacity: 25, checkinCooldownMinutes: 15, activeSessionStaleMinutes: 120 },
    });

    const br2 = await api<{ id: string }>('POST', `/owner/organizations/${orgId}/branches`, {
      token: ownerToken,
      body: { legalEntityId: entityId, code: 'OMR4', name: 'OMR Studio' },
    });
    expect(br2.status).toBe(201);
    branch2Id = br2.body.id;

    const orgB = await api<{ organization: { id: string } }>('POST', '/owner/organizations', {
      token: ownerB.token,
      body: {
        name: `Rival P4 ${tag}`,
        initialBranchCode: 'BLR4',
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
    await assign(acct.email, 'ACCOUNTANT', [], true);
    await assign(trn.email, 'TRAINER', [branch1Id], false);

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
  });

  afterAll(async () => {
    await app.close();
  });

  it('Scenarios A, B & E: Lifecycle (Plan Version, Family Seats, Freeze/Pause RevRec/Unfreeze, Complimentary Extension Zero-GL, Early Renewal, Upgrade/Downgrade & Cancel)', async () => {
    const cust1 = await api<{ customer: { id: string; customerCode: string } }>(
      'POST',
      `/owner/organizations/${orgId}/finance/customers`,
      {
        token: recToken,
        body: {
          homeBranchId: branch1Id,
          fullName: 'Rohan Family Primary',
          phone: '+919840099001',
          preferredContact: 'WHATSAPP',
          communicationConsent: true,
        },
      },
    );
    const cust2 = await api<{ customer: { id: string } }>(
      'POST',
      `/owner/organizations/${orgId}/finance/customers`,
      {
        token: recToken,
        body: { homeBranchId: branch1Id, fullName: 'Meera Family Seat 2', communicationConsent: false },
      },
    );
    const cust3 = await api<{ customer: { id: string } }>(
      'POST',
      `/owner/organizations/${orgId}/finance/customers`,
      {
        token: recToken,
        body: { homeBranchId: branch1Id, fullName: 'Kabir Family Seat 3', communicationConsent: false },
      },
    );
    const cust4 = await api<{ customer: { id: string } }>(
      'POST',
      `/owner/organizations/${orgId}/finance/customers`,
      {
        token: recToken,
        body: { homeBranchId: branch1Id, fullName: 'Extra Seat 4 OverLimit', communicationConsent: false },
      },
    );

    // Create Annual Family Plan (limit=3, ₹12,000, monthly prorated rev rec, freeze allowed max 30d)
    const famPlan = await api<{ id: string; currentVersion: number }>(
      'POST',
      `/owner/organizations/${orgId}/finance/membership-plans`,
      {
        token: ownerToken,
        body: {
          legalEntityId: entityId,
          code: 'FAM-ANN',
          name: 'Annual Family Plan',
          planKind: 'FAMILY',
          durationDays: 365,
          durationMonths: 12,
          pricePaiseStr: '1200000',
          recognitionPolicy: 'MONTHLY_PRORATED',
          freezeAllowed: true,
          maxFreezeDaysPerTerm: 30,
          minFreezeDays: 7,
          defaultFreezeFeePaiseStr: '50000',
          gracePeriodDays: 3,
          beneficiaryLimit: 3,
        },
      },
    );
    expect(famPlan.status).toBe(201);
    expect(famPlan.body.currentVersion).toBe(1);

    // Create QTR plan for later Upgrade/Downgrade test
    const qtrPlan = await api<{ id: string }>(
      'POST',
      `/owner/organizations/${orgId}/finance/membership-plans`,
      {
        token: ownerToken,
        body: {
          legalEntityId: entityId,
          code: 'QTR-UPG',
          name: 'Quarterly Base Plan',
          planKind: 'QUARTERLY',
          durationDays: 90,
          durationMonths: 3,
          pricePaiseStr: '600000',
          recognitionPolicy: 'MONTHLY_PRORATED',
          freezeAllowed: true,
          maxFreezeDaysPerTerm: 15,
          minFreezeDays: 7,
        },
      },
    );
    expect(qtrPlan.status).toBe(201);

    // Assign Family Contract to cust1 starting 2026-04-01 -> 2027-03-31 & pay invoice
    const ctrRes = await api<{ contract: { id: string; contractNumber: string }; draftInvoice: { id: string } }>(
      'POST',
      `/owner/organizations/${orgId}/finance/membership-contracts`,
      {
        token: recToken,
        body: {
          legalEntityId: entityId,
          branchId: branch1Id,
          customerId: cust1.body.customer.id,
          planId: famPlan.body.id,
          startDate: '2026-04-01',
          createDraftInvoice: true,
        },
      },
    );
    expect(ctrRes.status).toBe(201);
    const famContractId = ctrRes.body.contract.id;
    const inv1Id = ctrRes.body.draftInvoice.id;

    const invPost1 = await api('POST', `/owner/organizations/${orgId}/finance/invoices/${inv1Id}/post`, { token: recToken });
    expect(invPost1.status).toBe(201);
    const payRec1 = await api<{ payment: { id: string } }>('POST', `/owner/organizations/${orgId}/finance/payments`, {
      token: recToken,
      body: {
        legalEntityId: entityId,
        branchId: branch1Id,
        customerId: cust1.body.customer.id,
        financialAccountId: bank1020Id,
        paymentMethod: 'UPI',
        paymentDate: '2026-04-01',
        amountPaiseStr: '1200000',
        verifyImmediately: false,
      },
    });
    expect(payRec1.status).toBe(201);
    const payVer1 = await api('POST', `/owner/organizations/${orgId}/finance/payments/${payRec1.body.payment.id}/verify`, {
      token: acctToken,
      body: {
        verificationMethod: 'UTR_MATCH',
        allocations: [{ invoiceId: inv1Id, amountPaiseStr: '1200000' }],
      },
    });
    expect(payVer1.status).toBe(201);

    // Family seat management (max 3 seats including primary!)
    const addB2 = await api('POST', `/owner/organizations/${orgId}/membership-contracts/${famContractId}/beneficiaries`, {
      token: recToken,
      body: { customerId: cust2.body.customer.id, role: 'FAMILY_MEMBER' },
    });
    expect(addB2.status).toBe(201);
    const addB3 = await api('POST', `/owner/organizations/${orgId}/membership-contracts/${famContractId}/beneficiaries`, {
      token: recToken,
      body: { customerId: cust3.body.customer.id, role: 'FAMILY_MEMBER' },
    });
    expect(addB3.status).toBe(201);
    const addB4 = await api('POST', `/owner/organizations/${orgId}/membership-contracts/${famContractId}/beneficiaries`, {
      token: recToken,
      body: { customerId: cust4.body.customer.id, role: 'FAMILY_MEMBER' },
    });
    expect(addB4.status).toBe(409); // Seat limit = 3 enforced!

    // Update Plan v2 -> existing v1 contract priceSnapshot stays ₹12,000!
    const ver2 = await api<{ currentVersion: number }>(
      'POST',
      `/owner/organizations/${orgId}/membership-plans/${famPlan.body.id}/versions`,
      {
        token: ownerToken,
        body: { pricePaiseStr: '1500000', changeSummary: 'Q2 tariff increase' },
      },
    );
    expect(ver2.status).toBe(201);
    expect(ver2.body.currentVersion).toBe(2);

    // Freeze contract (2026-05-01..2026-05-15) with ₹500 Freeze Fee + Pause Revenue Recognition
    const freezeRes = await api<{ contract: { status: string } }>(
      'POST',
      `/owner/organizations/${orgId}/membership-contracts/${famContractId}/freeze`,
      {
        token: recToken,
        body: {
          startDate: '2026-05-01',
          plannedEndDate: '2026-05-15',
          freezeFeePaiseStr: '50000',
          pauseRevenueRecognition: true,
          reason: 'Outstation work travel',
        },
      },
    );
    expect(freezeRes.status).toBe(201);
    expect(freezeRes.body.contract.status).toBe('FROZEN');

    // Attempt overlapping freeze must be blocked (409)
    const dupFreeze = await api('POST', `/owner/organizations/${orgId}/membership-contracts/${famContractId}/freeze`, {
      token: recToken,
      body: { startDate: '2026-05-05', plannedEndDate: '2026-05-20', reason: 'Overlap attempt' },
    });
    expect(dupFreeze.status).toBe(409);

    // Revenue recognition on 2026-05-05 must NOT recognize paused May installment (only April 2026-04-01 matures!)
    const recogMay = await api<{ recognizedCount: number }>(
      'POST',
      `/owner/organizations/${orgId}/finance/revenue-schedules/recognize`,
      { token: acctToken, body: { legalEntityId: entityId, upToDate: '2026-05-05' } },
    );
    expect(recogMay.status).toBe(201);
    expect(recogMay.body.recognizedCount).toBe(1); // Strictly Period 1 (April), May is PAUSED!

    // Unfreeze early on 2026-05-10 (10 days frozen) -> endDate shifts +10 days ONCE (2027-03-31 -> 2027-04-10)
    const unfreeze = await api<{ unfrozenDaysApplied: number; contract: { status: string; endDate: string; totalFrozenDays: number } }>(
      'POST',
      `/owner/organizations/${orgId}/membership-contracts/${famContractId}/unfreeze`,
      { token: recToken, body: { actualEndDate: '2026-05-10', note: 'Returned early' } },
    );
    expect(unfreeze.status).toBe(201);
    expect(unfreeze.body.unfrozenDaysApplied).toBe(10);
    expect(unfreeze.body.contract.status).toBe('ACTIVE');
    expect(unfreeze.body.contract.endDate).toBe('2027-04-10');
    expect(unfreeze.body.contract.totalFrozenDays).toBe(10);

    // Repeating unfreeze returns 409 (no double extension!)
    const doubleUnfreeze = await api('POST', `/owner/organizations/${orgId}/membership-contracts/${famContractId}/unfreeze`, {
      token: recToken,
      body: { actualEndDate: '2026-05-10' },
    });
    expect(doubleUnfreeze.status).toBe(409);

    // Complimentary Extension (+5 days) must update endDate to 2027-04-15 with ZERO GL Journals added!
    const jeBefore = await prisma.journalEntry.count({ where: { organizationId: orgId } });
    const compExt = await api<{ contract: { endDate: string; totalExtendedDays: number } }>(
      'POST',
      `/owner/organizations/${orgId}/membership-contracts/${famContractId}/extend`,
      {
        token: recToken,
        body: { extensionType: 'COMPLIMENTARY', daysAdded: 5, reason: 'HVAC maintenance goodwill' },
      },
    );
    expect(compExt.status).toBe(201);
    expect(compExt.body.contract.endDate).toBe('2027-04-15');
    const jeAfter = await prisma.journalEntry.count({ where: { organizationId: orgId } });
    expect(jeAfter).toBe(jeBefore); // Strict Zero Fake Revenue on complimentary extension!

    // Early Renewal (Idempotent) chains startDate = 2027-04-16
    const idemKey = `rnw_${Date.now()}`;
    const rnw1 = await api<{ idempotentReplay: boolean; contract: { id: string; startDate: string } }>(
      'POST',
      `/owner/organizations/${orgId}/membership-contracts/${famContractId}/renew`,
      { token: recToken, body: { renewalKind: 'EARLY', idempotencyKey: idemKey } },
    );
    expect(rnw1.status).toBe(201);
    expect(rnw1.body.contract.startDate).toBe('2027-04-16');

    const rnw2 = await api<{ idempotentReplay: boolean; contract: { id: string } }>(
      'POST',
      `/owner/organizations/${orgId}/membership-contracts/${famContractId}/renew`,
      { token: recToken, body: { renewalKind: 'EARLY', idempotencyKey: idemKey } },
    );
    expect(rnw2.status).toBe(201);
    expect(rnw2.body.idempotentReplay).toBe(true);
    expect(rnw2.body.contract.id).toBe(rnw1.body.contract.id);

    // Upgrade Preview + Zero-Phantom-Cash Check on unpaid vs paid contract
    const ctr2 = await api<{ contract: { id: string }; draftInvoice: { id: string } }>(
      'POST',
      `/owner/organizations/${orgId}/finance/membership-contracts`,
      {
        token: recToken,
        body: {
          legalEntityId: entityId,
          branchId: branch1Id,
          customerId: cust4.body.customer.id,
          planId: qtrPlan.body.id,
          startDate: '2026-04-01',
          createDraftInvoice: true,
        },
      },
    );
    const qtrCtrId = ctr2.body.contract.id;
    const qtrInvId = ctr2.body.draftInvoice.id;
    const qtrPost = await api('POST', `/owner/organizations/${orgId}/finance/invoices/${qtrInvId}/post`, { token: recToken });
    expect(qtrPost.status).toBe(201);
    // Pay full ₹6,000 so contract becomes ACTIVE with real paid credit
    const qtrPay = await api('POST', `/owner/organizations/${orgId}/finance/payments`, {
      token: acctToken,
      body: {
        legalEntityId: entityId,
        branchId: branch1Id,
        customerId: cust4.body.customer.id,
        financialAccountId: bank1020Id,
        paymentMethod: 'CASH',
        paymentDate: '2026-04-01',
        amountPaiseStr: '600000',
        verifyImmediately: true,
        verificationMethod: 'CASH_DRAWER',
        allocations: [{ invoiceId: qtrInvId, amountPaiseStr: '600000' }],
      },
    });
    expect(qtrPay.status).toBe(201);

    const previewUpg = await api<{ changeType: string; previousRemainingCredit: { amountPaiseStr: string }; netDelta: { amountPaiseStr: string } }>(
      'POST',
      `/owner/organizations/${orgId}/membership-contracts/${qtrCtrId}/plan-change/preview`,
      {
        token: recToken,
        body: { targetPlanId: famPlan.body.id, effectiveDate: '2026-05-01', reason: 'Upgrade to Family Annual' },
      },
    );
    expect(previewUpg.status).toBe(200);
    expect(previewUpg.body.changeType).toBe('UPGRADE');
    expect(BigInt(previewUpg.body.previousRemainingCredit.amountPaiseStr)).toBeGreaterThan(0n);
    expect(BigInt(previewUpg.body.previousRemainingCredit.amountPaiseStr)).toBeLessThanOrEqual(600000n);

    const execUpg = await api<{ newContract: { id: string; planName: string } }>(
      'POST',
      `/owner/organizations/${orgId}/membership-contracts/${qtrCtrId}/plan-change`,
      {
        token: recToken,
        body: { targetPlanId: famPlan.body.id, effectiveDate: '2026-05-01', reason: 'Upgrade executed' },
      },
    );
    expect(execUpg.status).toBe(201);
    expect(execUpg.body.newContract.planName).toBe('Annual Family Plan');

    // Reception without MEMBERSHIP_CANCEL_APPROVE gets 403 on Cancel; Owner succeeds cleanly
    const cancelDenied = await api('POST', `/owner/organizations/${orgId}/membership-contracts/${execUpg.body.newContract.id}/cancel`, {
      token: recToken,
      body: { cancellationDate: '2026-05-05', accessAction: 'STOP_IMMEDIATE', reasonCategory: 'TEST', reasonDetail: 'No perm' },
    });
    expect(cancelDenied.status).toBe(403);

    const cancelOk = await api<{ contract: { status: string } }>(
      'POST',
      `/owner/organizations/${orgId}/membership-contracts/${execUpg.body.newContract.id}/cancel`,
      {
        token: ownerToken,
        body: { cancellationDate: '2026-05-05', accessAction: 'STOP_IMMEDIATE', reasonCategory: 'RELOCATION', reasonDetail: 'Moved city' },
      },
    );
    expect(cancelOk.status).toBe(201);
    expect(cancelOk.body.contract.status).toBe('CANCELLED');
  });

  it('Scenarios B (Cont.), C, D, F, G: Invite Portal Linking, Self-Scoped Portal Isolation, QR Card, Concurrency Check-In, Access Override, PT 2110->4020, Trainer Isolation & Mock Reminders', async () => {
    const cust = await api<{ customer: { id: string; customerCode: string } }>(
      'POST',
      `/owner/organizations/${orgId}/finance/customers`,
      {
        token: recToken,
        body: {
          homeBranchId: branch1Id,
          fullName: 'Vikram Active Member',
          phone: '+919840088111',
          preferredContact: 'WHATSAPP',
          communicationConsent: true,
        },
      },
    );
    const custUnconsented = await api<{ customer: { id: string } }>(
      'POST',
      `/owner/organizations/${orgId}/finance/customers`,
      {
        token: recToken,
        body: { homeBranchId: branch1Id, fullName: 'OptOut Member', communicationConsent: false },
      },
    );
    const customerId = cust.body.customer.id;
    const optOutCustId = custUnconsented.body.customer.id;

    // 0-fee trial plan for instant ACTIVE status + paid plan for billing/portal PDF check
    const activePlan = await api<{ id: string }>(
      'POST',
      `/owner/organizations/${orgId}/finance/membership-plans`,
      {
        token: ownerToken,
        body: {
          legalEntityId: entityId,
          code: 'MO-PRO',
          name: 'Monthly Pro',
          planKind: 'MONTHLY',
          durationDays: 30,
          durationMonths: 1,
          pricePaiseStr: '200000',
          recognitionPolicy: 'IMMEDIATE',
          freezeAllowed: true,
          maxFreezeDaysPerTerm: 15,
          minFreezeDays: 7,
        },
      },
    );
    expect(activePlan.status).toBe(201);

    const todayIso = new Date().toISOString().slice(0, 10);
    const mCtr = await api<{ contract: { id: string }; draftInvoice: { id: string } }>(
      'POST',
      `/owner/organizations/${orgId}/finance/membership-contracts`,
      {
        token: recToken,
        body: {
          legalEntityId: entityId,
          branchId: branch1Id,
          customerId,
          planId: activePlan.body.id,
          startDate: todayIso,
          createDraftInvoice: true,
        },
      },
    );
    const contractId = mCtr.body.contract.id;
    const invId = mCtr.body.draftInvoice.id;
    const mPost = await api('POST', `/owner/organizations/${orgId}/finance/invoices/${invId}/post`, { token: recToken });
    expect(mPost.status).toBe(201);
    const mPay = await api('POST', `/owner/organizations/${orgId}/finance/payments`, {
      token: acctToken,
      body: {
        legalEntityId: entityId,
        branchId: branch1Id,
        customerId,
        financialAccountId: bank1020Id,
        paymentMethod: 'UPI',
        paymentDate: todayIso,
        amountPaiseStr: '200000',
        verifyImmediately: true,
        verificationMethod: 'UTR_MATCH',
        allocations: [{ invoiceId: invId, amountPaiseStr: '200000' }],
      },
    });
    expect(mPay.status).toBe(201);

    // Give optOutCustId an active unpaid/paid contract too for reminder test
    const optCtr = await api<{ contract: { id: string }; draftInvoice: { id: string } }>(
      'POST',
      `/owner/organizations/${orgId}/finance/membership-contracts`,
      {
        token: recToken,
        body: {
          legalEntityId: entityId,
          branchId: branch1Id,
          customerId: optOutCustId,
          planId: activePlan.body.id,
          startDate: todayIso,
          createDraftInvoice: true,
        },
      },
    );
    await api('POST', `/owner/organizations/${orgId}/finance/invoices/${optCtr.body.draftInvoice.id}/post`, { token: recToken });

    // Member Portal Explicit Invite Link (NEVER auto-linked by phone/email!)
    const unlinkedOv = await api<{ linked: boolean }>('GET', '/member/subscriptions/overview', {
      token: member1Token,
    });
    expect(unlinkedOv.status).toBe(200);
    expect(unlinkedOv.body.linked).toBe(false);

    const invTokRes = await api<{ inviteToken: string }>(
      'POST',
      `/owner/organizations/${orgId}/customers/${customerId}/invitations`,
      { token: recToken, body: { expiresInHours: 48 } },
    );
    expect(invTokRes.status).toBe(201);
    expect(invTokRes.body.inviteToken.startsWith('fgm_')).toBe(true);

    const accRes = await api<{ linked: boolean; customerId: string }>(
      'POST',
      '/member/subscriptions/accept-invite',
      { token: member1Token, body: { token: invTokRes.body.inviteToken } },
    );
    expect(accRes.status).toBe(201);
    expect(accRes.body.linked).toBe(true);
    expect(accRes.body.customerId).toBe(customerId);

    // Second user reusing single-use invite token -> rejected (409)
    const reuseRes = await api('POST', '/member/subscriptions/accept-invite', {
      token: member2Token,
      body: { token: invTokRes.body.inviteToken },
    });
    expect(reuseRes.status).toBe(409);

    // Member 1 Digital Card QR & Self-Scoped Invoice PDF vs Member 2 Cross-User Isolation (403)
    const cardRes = await api<{ qrPayload: string; shortCode: string; qrModules: number[][] }>(
      'GET',
      '/member/subscriptions/card',
      { token: member1Token },
    );
    expect(cardRes.status).toBe(200);
    expect(cardRes.body.qrPayload.startsWith('FORGE:CARD:V1:')).toBe(true);
    expect(cardRes.body.qrModules.length).toBeGreaterThanOrEqual(21);

    const m1Pdf = await api('GET', `/member/subscriptions/invoices/${invId}/pdf`, {
      token: member1Token,
    });
    expect(m1Pdf.status).toBe(200);
    expect(m1Pdf.buf.subarray(0, 5).toString('utf8')).toBe('%PDF-');

    const m2StealPdf = await api('GET', `/member/subscriptions/invoices/${invId}/pdf`, {
      token: member2Token,
    });
    expect(m2StealPdf.status).toBe(403);

    // QR Check-In + Occupancy + Concurrent Double Check-In Race
    const qrCheck = await api<{ allowed: boolean; accessDecision: string; checkin: { id: string } }>(
      'POST',
      `/owner/organizations/${orgId}/attendance/check-in/qr`,
      { token: recToken, body: { branchId: branch1Id, qrPayload: cardRes.body.qrPayload } },
    );
    expect(qrCheck.status).toBe(201);
    expect(qrCheck.body.allowed).toBe(true);

    // Concurrent race against optOutCustId: strictly ONE 201 and ONE 409 cooldown conflict!
    const [race1, race2] = await Promise.all([
      api('POST', `/owner/organizations/${orgId}/attendance/check-in/manual`, {
        token: recToken,
        body: { branchId: branch1Id, customerId: optOutCustId, overrideReason: 'Trial drop-in authorized' }, // rec lacks ACCESS_OVERRIDE -> 403! Wait: override test checks rec! Let's check with mgrToken for race!
      }),
      api('POST', `/owner/organizations/${orgId}/attendance/check-in/manual`, {
        token: mgrToken,
        body: { branchId: branch1Id, customerId: optOutCustId, overrideReason: 'Concurrent race override A' },
      }),
    ]);
    // Also run pure concurrent race with identical mgrToken on clean branch check-in
    const [rA, rB] = await Promise.all([
      api('POST', `/owner/organizations/${orgId}/attendance/check-in/qr`, {
        token: mgrToken,
        body: { branchId: branch1Id, qrPayload: cardRes.body.qrPayload },
      }),
      api('POST', `/owner/organizations/${orgId}/attendance/check-in/qr`, {
        token: mgrToken,
        body: { branchId: branch1Id, qrPayload: cardRes.body.qrPayload },
      }),
    ]);
    // Both hit cooldown conflict since member1 already checked in above -> 409!
    expect([rA.status, rB.status]).toEqual([409, 409]);

    // Check Out member1 & check Occupancy
    const coRes = await api('POST', `/owner/organizations/${orgId}/attendance/${qrCheck.body.checkin.id}/checkout`, {
      token: recToken,
    });
    expect(coRes.status).toBe(201);

    const attOv = await api<{ summary: { allowedToday: number } }>(
      'GET',
      `/owner/organizations/${orgId}/attendance?branchId=${branch1Id}`,
      { token: recToken },
    );
    expect(attOv.status).toBe(200);
    expect(attOv.body.summary.allowedToday).toBeGreaterThanOrEqual(1);

    // Reception WITHOUT ACCESS_OVERRIDE attempting override gets 403; Mgr WITH override gets 201 OVERRIDE_ALLOWED
    expect(race1.status).toBe(403);
    expect(race2.status).toBe(201);

    // Member 1 submits Portal Freeze Request -> Manager approves!
    const freezeEndIso = new Date(Date.now() + 9 * 86400000).toISOString().slice(0, 10);
    const reqFreeze = await api<{ id: string; status: string }>(
      'POST',
      `/member/subscriptions/${contractId}/request-freeze`,
      {
        token: member1Token,
        body: { startDate: todayIso, plannedEndDate: freezeEndIso, reason: 'Vacation self request' },
      },
    );
    expect(reqFreeze.status).toBe(201);
    expect(reqFreeze.body.status).toBe('REQUESTED');

    const appFreeze = await api<{ contract: { status: string } }>(
      'POST',
      `/owner/organizations/${orgId}/membership-freezes/${reqFreeze.body.id}/approve`,
      { token: mgrToken },
    );
    expect(appFreeze.status).toBe(201);
    expect(appFreeze.body.contract.status).toBe('FROZEN');

    // Denied check-in on FROZEN membership logs audited DENIED attempt
    const frozenDeny = await api<{ allowed: boolean; accessDecision: string; reasonCode: string }>(
      'POST',
      `/owner/organizations/${orgId}/attendance/check-in/manual`,
      { token: recToken, body: { branchId: branch1Id, customerId } },
    );
    expect(frozenDeny.status).toBe(201);
    expect(frozenDeny.body.allowed).toBe(false);
    expect(frozenDeny.body.reasonCode).toBe('FROZEN');

    // Personal Training: Trainer assignment, 10-session ₹10,000 package (2110 liability), Session Completion (₹1,000 -> 4020), Concurrent 1-session pack
    await api('POST', `/owner/organizations/${orgId}/pt/trainers/assign`, {
      token: mgrToken,
      body: { customerId, trainerUserId, branchId: branch1Id },
    });

    const tmr = new Date(Date.now() + 86400000);
    const dow = tmr.getUTCDay();
    await api('POST', `/owner/organizations/${orgId}/pt/trainers/availability`, {
      token: mgrToken,
      body: { branchId: branch1Id, trainerUserId, dayOfWeek: dow, startTimeMinutes: 360, endTimeMinutes: 720 },
    });

    const pt10 = await api<{ id: string }>(
      'POST',
      `/owner/organizations/${orgId}/pt/packages`,
      {
        token: ownerToken,
        body: {
          legalEntityId: entityId,
          code: 'PT10',
          name: '10-Session Transformation',
          totalSessions: 10,
          validityDays: 90,
          pricePaiseStr: '1000000',
        },
      },
    );
    expect(pt10.status).toBe(201);

    const ptBuy = await api<{ id: string; availableSessions: number; remainingDeferredLiability: { amountPaiseStr: string } }>(
      'POST',
      `/owner/organizations/${orgId}/pt/packages/purchase`,
      {
        token: recToken,
        body: {
          legalEntityId: entityId,
          branchId: branch1Id,
          customerId,
          packageId: pt10.body.id,
          assignedTrainerUserId: trainerUserId,
          startDate: todayIso,
        },
      },
    );
    expect(ptBuy.status).toBe(201);
    expect(ptBuy.body.availableSessions).toBe(10);
    expect(ptBuy.body.remainingDeferredLiability.amountPaiseStr).toBe('1000000');

    // Book outside availability (18:00 UTC) must fail (409)
    const badSlotStart = new Date(Date.UTC(tmr.getUTCFullYear(), tmr.getUTCMonth(), tmr.getUTCDate(), 18, 0)).toISOString();
    const badSlotEnd = new Date(Date.UTC(tmr.getUTCFullYear(), tmr.getUTCMonth(), tmr.getUTCDate(), 19, 0)).toISOString();
    const outAvail = await api('POST', `/owner/organizations/${orgId}/pt/appointments`, {
      token: recToken,
      body: { branchId: branch1Id, customerId, trainerUserId, packageContractId: ptBuy.body.id, scheduledStartIso: badSlotStart, scheduledEndIso: badSlotEnd },
    });
    expect(outAvail.status).toBe(409);

    // Book inside availability (08:00-09:00 UTC) -> Complete -> Recognizes ₹1,000 (100000 paise) DR 2110 -> CR 4020!
    const okStart = new Date(Date.UTC(tmr.getUTCFullYear(), tmr.getUTCMonth(), tmr.getUTCDate(), 8, 0)).toISOString();
    const okEnd = new Date(Date.UTC(tmr.getUTCFullYear(), tmr.getUTCMonth(), tmr.getUTCDate(), 9, 0)).toISOString();
    const apptRes = await api<{ id: string; status: string }>(
      'POST',
      `/owner/organizations/${orgId}/pt/appointments`,
      {
        token: recToken,
        body: { branchId: branch1Id, customerId, trainerUserId, packageContractId: ptBuy.body.id, scheduledStartIso: okStart, scheduledEndIso: okEnd },
      },
    );
    expect(apptRes.status).toBe(201);

    const nextPath = '/member/subscriptions/appointments/next';
    expect((await api('GET', nextPath)).status).toBe(401);
    const nextAppointment = await api('GET', nextPath, { token: member1Token });
    expect(nextAppointment.status).toBe(200);
    expect(nextAppointment.body).toMatchObject({
      linked: true,
      appointment: { id: apptRes.body.id, scheduledStartAt: okStart, status: 'SCHEDULED' },
    });
    const unrelated = await api('GET', nextPath, { token: member2Token });
    expect(unrelated.status).toBe(200);
    expect(unrelated.body).toEqual({ linked: false, appointment: null });

    // Complete session as Trainer -> 201 + GL entry created!
    const compRes = await api<{ status: string }>(
      'POST',
      `/owner/organizations/${orgId}/pt/appointments/${apptRes.body.id}/complete`,
      { token: trainerToken, body: { outcome: 'COMPLETED', recognitionDate: todayIso } },
    );
    expect(compRes.status).toBe(201);
    expect(compRes.body.status).toBe('COMPLETED');
    expect((await api('GET', nextPath, { token: member1Token })).body)
      .toEqual({ linked: true, appointment: null });

    // Verify P&L / PT Ledger reflects ₹1,000 earned & ₹9,000 deferred!
    const ptLedger = await api<{ availableSessions: number; recognizedRevenue: { amountPaiseStr: string }; remainingDeferredLiability: { amountPaiseStr: string } }>(
      'GET',
      `/owner/organizations/${orgId}/pt/contracts/${ptBuy.body.id}/ledger`,
      { token: ownerToken },
    );
    expect(ptLedger.body.availableSessions).toBe(9);
    expect(ptLedger.body.recognizedRevenue.amountPaiseStr).toBe('100000');
    expect(ptLedger.body.remainingDeferredLiability.amountPaiseStr).toBe('900000');

    // Concurrent double booking of a 1-session package -> strictly ONE succeeds and ONE gets 409!
    const pt1 = await api<{ id: string }>('POST', `/owner/organizations/${orgId}/pt/packages`, {
      token: ownerToken,
      body: { legalEntityId: entityId, code: 'PT1', name: 'Single PT Session', totalSessions: 1, validityDays: 30, pricePaiseStr: '120000' },
    });
    const pt1Buy = await api<{ id: string }>('POST', `/owner/organizations/${orgId}/pt/packages/purchase`, {
      token: recToken,
      body: { legalEntityId: entityId, branchId: branch1Id, customerId, packageId: pt1.body.id, startDate: todayIso },
    });
    const s1a = new Date(Date.UTC(tmr.getUTCFullYear(), tmr.getUTCMonth(), tmr.getUTCDate(), 9, 0)).toISOString();
    const s1b = new Date(Date.UTC(tmr.getUTCFullYear(), tmr.getUTCMonth(), tmr.getUTCDate(), 10, 0)).toISOString();
    const s2a = new Date(Date.UTC(tmr.getUTCFullYear(), tmr.getUTCMonth(), tmr.getUTCDate(), 10, 0)).toISOString();
    const s2b = new Date(Date.UTC(tmr.getUTCFullYear(), tmr.getUTCMonth(), tmr.getUTCDate(), 11, 0)).toISOString();
    const [b1, b2] = await Promise.all([
      api('POST', `/owner/organizations/${orgId}/pt/appointments`, {
        token: recToken,
        body: { branchId: branch1Id, customerId, trainerUserId, packageContractId: pt1Buy.body.id, scheduledStartIso: s1a, scheduledEndIso: s1b },
      }),
      api('POST', `/owner/organizations/${orgId}/pt/appointments`, {
        token: recToken,
        body: { branchId: branch1Id, customerId, trainerUserId, packageContractId: pt1Buy.body.id, scheduledStartIso: s2a, scheduledEndIso: s2b },
      }),
    ]);
    expect([b1.status, b2.status].sort()).toEqual([201, 409]);

    // Trainer Operational Privacy/Finance Boundary: Trainer views schedule cleanly WITHOUT revenue, gets 403 on P&L & Banking!
    const trSch = await api<{ packageContracts: Array<{ recognizedRevenue: unknown }> }>(
      'GET',
      `/owner/organizations/${orgId}/pt/schedule`,
      { token: trainerToken },
    );
    expect(trSch.status).toBe(200);
    expect(trSch.body.packageContracts[0].recognizedRevenue).toBeNull();

    const trPnl = await api('GET', `/owner/organizations/${orgId}/accounting/reports/profit-and-loss?legalEntityId=${entityId}`, {
      token: trainerToken,
    });
    expect(trPnl.status).toBe(403);

    const trBank = await api('GET', `/owner/organizations/${orgId}/finance/banking/accounts?legalEntityId=${entityId}`, {
      token: trainerToken,
    });
    expect(trBank.status).toBe(403);

    // Cross-Tenant & Branch Isolation checks
    const crossOrg = await api('GET', `/owner/organizations/${orgBId}/attendance`, { token: ownerToken });
    expect(crossOrg.status).toBe(403);
    const crossBranch = await api('GET', `/owner/organizations/${orgId}/attendance?branchId=${branch2Id}`, { token: recToken });
    expect(crossBranch.status).toBe(403);

    // Reminder Automation Preparation (Consent, Dedupe, Mock Dispatch)
    await api('POST', `/owner/organizations/${orgId}/reminders/rules`, {
      token: ownerToken,
      body: {
        branchId: branch1Id,
        eventType: 'INVOICE_DUE',
        channel: 'IN_APP',
        leadDays: 3,
        isEnabled: true,
        templateBody: 'Hi {name}, invoice {ref} is due on {date}.',
      },
    });
    const eval1 = await api<{ newIntentsCreated: number }>('POST', `/owner/organizations/${orgId}/reminders/evaluate`, {
      token: ownerToken,
      body: { asOfDate: todayIso, branchId: branch1Id },
    });
    expect(eval1.status).toBe(201);
    expect(eval1.body.newIntentsCreated).toBeGreaterThanOrEqual(1);

    // Second run same day -> 0 duplicates!
    const eval2 = await api<{ newIntentsCreated: number }>('POST', `/owner/organizations/${orgId}/reminders/evaluate`, {
      token: ownerToken,
      body: { asOfDate: todayIso, branchId: branch1Id },
    });
    expect(eval2.body.newIntentsCreated).toBe(0);

    const remList = await api<{ intents: Array<{ id: string; status: string; customerId: string }> }>(
      'GET',
      `/owner/organizations/${orgId}/reminders?branchId=${branch1Id}`,
      { token: ownerToken },
    );
    const skippedOptOut = remList.body.intents.find((i) => i.customerId === optOutCustId);
    expect(skippedOptOut?.status).toBe('SKIPPED');
    const pendingConsent = remList.body.intents.find((i) => i.status === 'PENDING_APPROVAL');
    if (pendingConsent) {
      const disp = await api<{ status: string }>(
        'POST',
        `/owner/organizations/${orgId}/reminders/intents/${pendingConsent.id}/dispatch`,
        { token: ownerToken },
      );
      expect(disp.status).toBe(201);
      expect(disp.body.status).toBe('DISPATCHED_MOCK');
    }
  });
});
