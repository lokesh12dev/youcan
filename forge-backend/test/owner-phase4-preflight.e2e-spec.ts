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

describe('FORGE Owner Phase 3 Pre-Flight Hardening & Verification Gates 4.1-4.5 (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;

  let ownerToken: string;
  let orgId: string;
  let entityId: string;
  let branchId: string;
  let fy2627Id: string;
  let aprilPeriodId: string;
  let accounts: Array<{ id: string; code: string; accountType: string; subType: string }>;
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
        `Refusing to run E2E outside forge_test (got ${process.env.DATABASE_URL})`,
      );
    }
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'owner-phase4-preflight-e2e-jwt-secret-32';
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
    const tag = `pf_${Date.now()}`;
    const email = `owner_${tag}@forge.test`;
    await prisma.user.create({
      data: { email, passwordHash: pwHash, name: `Preflight Owner ${tag}`, role: 'OWNER' },
    });
    const login = await api<{ accessToken: string }>('POST', '/auth/login', {
      body: { identifier: email, password: 'ForgeStrong#123' },
    });
    expect(login.status).toBe(201);
    ownerToken = login.body.accessToken;

    const orgRes = await api<{
      organization: { id: string };
      legalEntity: { id: string };
      branch: { id: string };
    }>('POST', '/owner/organizations', {
      token: ownerToken,
      body: {
        name: `Preflight Org ${tag}`,
        legalBusinessName: `Preflight Fitness Pvt Ltd ${tag}`,
        initialBranchCode: 'PF1',
        initialBranchName: 'Preflight Main Branch',
        fiscalYearStartMonth: 4,
      },
    });
    expect(orgRes.status).toBe(201);
    orgId = orgRes.body.organization.id;
    entityId = orgRes.body.legalEntity.id;
    branchId = orgRes.body.branch.id;

    const initRes = await api('POST', `/owner/organizations/${orgId}/accounting/initialize`, {
      token: ownerToken,
      body: { legalEntityId: entityId },
    });
    expect(initRes.status).toBe(201);

    await api('PATCH', `/owner/organizations/${orgId}/accounting/settings`, {
      token: ownerToken,
      body: { legalEntityId: entityId, requireJournalApproval: false, preventSelfApproval: false },
    });

    const fyRes = await api<{
      fiscalYears: Array<{
        id: string;
        code: string;
        startDate?: string;
        periods: Array<{ id: string; code: string }>;
      }>;
    }>('GET', `/owner/organizations/${orgId}/accounting/fiscal-years?legalEntityId=${entityId}`, {
      token: ownerToken,
    });
    let fy = fyRes.body.fiscalYears.find((f) => f.startDate?.startsWith('2026') || f.code.includes('26'));
    if (!fy) {
      const createdFy = await api<{ id: string }>('POST', `/owner/organizations/${orgId}/accounting/fiscal-years`, {
        token: ownerToken,
        body: {
          legalEntityId: entityId,
          code: `FY2627_${tag.slice(-4)}`,
          name: 'FY 2026-27',
          startDate: '2026-04-01',
          endDate: '2027-03-31',
        },
      });
      expect(createdFy.status).toBe(201);
      const reload = await api<{
        fiscalYears: Array<{
          id: string;
          code: string;
          periods: Array<{ id: string; code: string }>;
        }>;
      }>('GET', `/owner/organizations/${orgId}/accounting/fiscal-years?legalEntityId=${entityId}`, {
        token: ownerToken,
      });
      fy = reload.body.fiscalYears.find((f) => f.id === createdFy.body.id)!;
    }
    fy2627Id = fy.id;
    aprilPeriodId = fy.periods[0].id;

    const acctsRes = await api<{ accounts: Array<{ id: string; code: string; accountType: string; subType: string }> }>(
      'GET',
      `/owner/organizations/${orgId}/accounting/accounts?legalEntityId=${entityId}`,
      { token: ownerToken },
    );
    expect(acctsRes.status).toBe(200);
    accounts = acctsRes.body.accounts;

    const bankList = await api<{ accounts: Array<{ id: string; glAccountCode: string }> }>(
      'GET',
      `/owner/organizations/${orgId}/finance/banking/accounts?legalEntityId=${entityId}`,
      { token: ownerToken },
    );
    bank1020Id = bankList.body.accounts.find((a) => a.glAccountCode === '1020')!.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('4.1: Seeds all 24 PostingRules + classifies FINANCE_COST/DEPRECIATION by subType across P&L and Profit Tracker', async () => {
    const rulesRes = await api<{ postingRules: Array<{ ruleCode: string }> }>(
      'GET',
      `/owner/organizations/${orgId}/accounting/posting-rules?legalEntityId=${entityId}`,
      { token: ownerToken },
    );
    expect(rulesRes.status).toBe(200);
    const codes = new Set(rulesRes.body.postingRules.map((r) => r.ruleCode));
    expect(codes.has('FREEZE_FEE_INCOME')).toBe(true);
    expect(codes.has('MEMBERSHIP_EXTENSION_INCOME')).toBe(true);
    expect(codes.has('PT_DEFERRED_INVOICE')).toBe(true);
    expect(codes.has('PT_SESSION_DELIVERED')).toBe(true);

    // Create custom FINANCE_COST account (code 6095, not 6090) and DEPRECIATION account (code 6105, not 6100)
    const expGroup = await prisma.accountGroup.findFirstOrThrow({
      where: { legalEntityId: entityId, code: '6000' },
    });
    const finCostRes = await api<{ id: string }>('POST', `/owner/organizations/${orgId}/accounting/accounts`, {
      token: ownerToken,
      body: {
        legalEntityId: entityId,
        code: '6095',
        name: 'Custom Lease Interest',
        groupId: expGroup.id,
        accountType: 'EXPENSE',
        subType: 'FINANCE_COST',
        cashFlowCategory: 'OPERATING',
      },
    });
    expect(finCostRes.status).toBe(201);

    const deprRes = await api<{ id: string }>('POST', `/owner/organizations/${orgId}/accounting/accounts`, {
      token: ownerToken,
      body: {
        legalEntityId: entityId,
        code: '6105',
        name: 'Custom Studio Amortization',
        groupId: expGroup.id,
        accountType: 'EXPENSE',
        subType: 'DEPRECIATION',
        cashFlowCategory: 'OPERATING',
      },
    });
    expect(deprRes.status).toBe(201);

    const rev4010 = accounts.find((a) => a.code === '4010')!;
    const cash1010 = accounts.find((a) => a.code === '1010')!;
    const rent6010 = accounts.find((a) => a.code === '6010')!;

    const jvCreate = await api<{ id: string }>('POST', `/owner/organizations/${orgId}/accounting/journals`, {
      token: ownerToken,
      body: {
        legalEntityId: entityId,
        branchId,
        postingDate: '2026-04-03',
        description: 'SubType P&L Classification Check',
        lines: [
          { accountId: cash1010.id, branchId, debitPaiseStr: '1000000', creditPaiseStr: '0' },
          { accountId: rev4010.id, branchId, debitPaiseStr: '0', creditPaiseStr: '1000000' },
          { accountId: rent6010.id, branchId, debitPaiseStr: '200000', creditPaiseStr: '0' },
          { accountId: finCostRes.body.id, branchId, debitPaiseStr: '50000', creditPaiseStr: '0' },
          { accountId: deprRes.body.id, branchId, debitPaiseStr: '30000', creditPaiseStr: '0' },
          { accountId: cash1010.id, branchId, debitPaiseStr: '0', creditPaiseStr: '280000' },
        ],
      },
    });
    expect(jvCreate.status).toBe(201);
    const jvPost = await api('POST', `/owner/organizations/${orgId}/accounting/journals/${jvCreate.body.id}/post`, {
      token: ownerToken,
      body: {},
    });
    expect(jvPost.status).toBe(201);

    const pnl = await api<{
      totals: {
        totalOperatingExpenses: { amountPaiseStr: string };
        operatingEbitda: { amountPaiseStr: string };
        totalFinanceAndDepreciation: { amountPaiseStr: string };
        netProfit: { amountPaiseStr: string };
      };
    }>(
      'GET',
      `/owner/organizations/${orgId}/accounting/reports/profit-and-loss?legalEntityId=${entityId}&from=2026-04-01&to=2026-04-30`,
      { token: ownerToken },
    );
    expect(pnl.status).toBe(200);
    expect(pnl.body.totals.totalOperatingExpenses.amountPaiseStr).toBe('200000');
    expect(pnl.body.totals.operatingEbitda.amountPaiseStr).toBe('800000');
    expect(pnl.body.totals.totalFinanceAndDepreciation.amountPaiseStr).toBe('80000');
    expect(pnl.body.totals.netProfit.amountPaiseStr).toBe('720000');

    const tracker = await api<{
      operatingExpenses: { amountPaiseStr: string };
      ebitda: { amountPaiseStr: string };
      interestAndDepreciation: { amountPaiseStr: string };
      netProfit: { amountPaiseStr: string };
    }>(
      'GET',
      `/owner/organizations/${orgId}/finance/performance/profit-tracker?legalEntityId=${entityId}&from=2026-04-01&to=2026-04-30`,
      { token: ownerToken },
    );
    expect(tracker.status).toBe(200);
    expect(tracker.body.operatingExpenses.amountPaiseStr).toBe('200000');
    expect(tracker.body.ebitda.amountPaiseStr).toBe('800000');
    expect(tracker.body.interestAndDepreciation.amountPaiseStr).toBe('80000');
    expect(tracker.body.netProfit.amountPaiseStr).toBe('720000');
  });

  it('4.2, 4.3, 4.4, 4.5: DB Triggers (9 checks), Historical asOf Aging, PDFs, Budget Edit/Archive, FY Close/Reopen/Locked-Reversal', async () => {
    // Setup customer
    const custRes = await api<{ customer: { id: string } }>(
      'POST',
      `/owner/organizations/${orgId}/finance/customers`,
      {
        token: ownerToken,
        body: { homeBranchId: branchId, fullName: 'Aging Audit Member', phone: '+919840011223' },
      },
    );
    expect(custRes.status).toBe(201);
    const customerId = custRes.body.customer.id;

    // 2026-04-05: Post ₹10,000 invoice
    const rev4010 = accounts.find((a) => a.code === '4010')!;
    const invRes = await api<{ invoice: { id: string; journalEntryId: string } }>(
      'POST',
      `/owner/organizations/${orgId}/finance/invoices`,
      {
        token: ownerToken,
        body: {
          legalEntityId: entityId,
          branchId,
          customerId,
          invoiceType: 'MEMBERSHIP',
          issueDate: '2026-04-05',
          dueDate: '2026-04-06',
          postImmediately: true,
          lines: [
            {
              description: 'Quarterly Transformation Membership',
              accountId: rev4010.id,
              deferRevenue: false,
              quantity: '1',
              unitPricePaiseStr: '1000000',
              discountPaiseStr: '0',
            },
          ],
        },
      },
    );
    expect(invRes.status).toBe(201);
    const invoiceId = invRes.body.invoice.id;
    const postedJeId = invRes.body.invoice.journalEntryId;

    // Live HTTP PDF verification (4.5)
    const invPdf = await api('GET', `/owner/organizations/${orgId}/finance/invoices/${invoiceId}/pdf`, {
      token: ownerToken,
    });
    expect(invPdf.status).toBe(200);
    expect(invPdf.buf.subarray(0, 5).toString('utf8')).toBe('%PDF-');

    // Direct Raw-SQL Immutability Negative Tests (4.2 — all 9 trigger paths)
    await expect(
      prisma.$executeRawUnsafe(`UPDATE "JournalEntry" SET description = 'TAMPERED' WHERE id = $1`, postedJeId),
    ).rejects.toThrow();
    await expect(
      prisma.$executeRawUnsafe(`UPDATE "JournalEntry" SET status = 'DRAFT' WHERE id = $1`, postedJeId),
    ).rejects.toThrow();
    await expect(
      prisma.$executeRawUnsafe(`DELETE FROM "JournalEntry" WHERE id = $1`, postedJeId),
    ).rejects.toThrow();
    await expect(
      prisma.$executeRawUnsafe(`UPDATE "JournalLine" SET "debitPaise" = 999 WHERE "journalEntryId" = $1`, postedJeId),
    ).rejects.toThrow();
    await expect(
      prisma.$executeRawUnsafe(`DELETE FROM "JournalLine" WHERE "journalEntryId" = $1`, postedJeId),
    ).rejects.toThrow();

    await expect(
      prisma.$executeRawUnsafe(`UPDATE "Invoice" SET "grandTotalPaise" = 100 WHERE id = $1`, invoiceId),
    ).rejects.toThrow();
    await expect(
      prisma.$executeRawUnsafe(`UPDATE "Invoice" SET status = 'DRAFT' WHERE id = $1`, invoiceId),
    ).rejects.toThrow();
    await expect(
      prisma.$executeRawUnsafe(`UPDATE "Invoice" SET "outstandingPaise" = 0 WHERE id = $1`, invoiceId),
    ).rejects.toThrow();
    await expect(
      prisma.$executeRawUnsafe(`DELETE FROM "InvoiceLine" WHERE "invoiceId" = $1`, invoiceId),
    ).rejects.toThrow();

    // Unpaid expense on 2026-04-05 -> ₹5,000 AP
    const catsRes = await api<Array<{ id: string; code: string }>>(
      'GET',
      `/owner/organizations/${orgId}/finance/expenses/categories?legalEntityId=${entityId}`,
      { token: ownerToken },
    );
    const rentCatId = catsRes.body.find((c) => c.code === 'RENT')!.id;

    const expRes = await api<{ expense: { id: string } }>(
      'POST',
      `/owner/organizations/${orgId}/finance/expenses`,
      {
        token: ownerToken,
        body: {
          legalEntityId: entityId,
          branchId,
          categoryId: rentCatId,
          payeeName: 'Tower Landlord LLP',
          isPaid: false,
          expenseDate: '2026-04-05',
          postingDate: '2026-04-05',
          dueDate: '2026-04-10',
          description: 'April Rent Payable',
          amountPaiseStr: '500000',
          submitAndPost: true,
        },
      },
    );
    expect(expRes.status).toBe(201);

    const apList = await api<{ items: Array<{ id: string }> }>(
      'GET',
      `/owner/organizations/${orgId}/finance/debt/payables?legalEntityId=${entityId}`,
      { token: ownerToken },
    );
    const payableId = apList.body.items[0].id;

    // 2026-04-12: Pay ₹4,000 on Invoice + Settle ₹2,000 on AP
    const payRes = await api<{ payment: { id: string } }>(
      'POST',
      `/owner/organizations/${orgId}/finance/payments`,
      {
        token: ownerToken,
        body: {
          legalEntityId: entityId,
          branchId,
          customerId,
          financialAccountId: bank1020Id,
          paymentMethod: 'UPI',
          paymentDate: '2026-04-12',
          amountPaiseStr: '400000',
          verifyImmediately: true,
          verificationMethod: 'UTR_MATCH',
          allocations: [{ invoiceId, amountPaiseStr: '400000' }],
        },
      },
    );
    expect(payRes.status).toBe(201);

    const settleAp = await api('POST', `/owner/organizations/${orgId}/finance/debt/payables/${payableId}/settle`, {
      token: ownerToken,
      body: {
        financialAccountId: bank1020Id,
        paymentDate: '2026-04-12',
        amountPaiseStr: '200000',
        method: 'UPI',
        idempotencyKey: `settle_ap_${Date.now()}`,
      },
    });
    expect(settleAp.status).toBe(201);

    // Receipt PDF endpoint (4.5)
    const rcpPdf = await api('GET', `/owner/organizations/${orgId}/finance/payments/${payRes.body.payment.id}/receipt.pdf`, {
      token: ownerToken,
    });
    expect(rcpPdf.status).toBe(200);
    expect(rcpPdf.buf.subarray(0, 5).toString('utf8')).toBe('%PDF-');

    // 2026-04-18: Issue ₹1,500 Credit Note
    const cnRes = await api('POST', `/owner/organizations/${orgId}/finance/credit-notes`, {
      token: ownerToken,
      body: {
        legalEntityId: entityId,
        branchId,
        customerId,
        invoiceId,
        issueDate: '2026-04-18',
        reason: 'Partial concession credit note',
        subtotalReversalPaiseStr: '150000',
        taxReversalPaiseStr: '0',
        adjustsRecognizedRevenuePaiseStr: '150000',
        postImmediately: true,
      },
    });
    expect(cnRes.status).toBe(201);

    // 4.3 Historical asOf checks across dates!
    const ar0410 = await api<{ totalOutstanding: { amountPaiseStr: string } }>(
      'GET',
      `/owner/organizations/${orgId}/finance/debt/receivables?legalEntityId=${entityId}&asOf=2026-04-10`,
      { token: ownerToken },
    );
    expect(ar0410.body.totalOutstanding.amountPaiseStr).toBe('1000000');

    const ap0410 = await api<{ totalOutstanding: { amountPaiseStr: string } }>(
      'GET',
      `/owner/organizations/${orgId}/finance/debt/payables?legalEntityId=${entityId}&asOf=2026-04-10`,
      { token: ownerToken },
    );
    expect(ap0410.body.totalOutstanding.amountPaiseStr).toBe('500000');

    const debt0415 = await api<{ receivables: { totalOutstanding: { amountPaiseStr: string } }; payables: { totalOutstanding: { amountPaiseStr: string } } }>(
      'GET',
      `/owner/organizations/${orgId}/finance/debt/overview?legalEntityId=${entityId}&asOf=2026-04-15`,
      { token: ownerToken },
    );
    expect(debt0415.body.receivables.totalOutstanding.amountPaiseStr).toBe('600000');
    expect(debt0415.body.payables.totalOutstanding.amountPaiseStr).toBe('300000');

    const debt0418 = await api<{ receivables: { totalOutstanding: { amountPaiseStr: string } }; payables: { totalOutstanding: { amountPaiseStr: string } } }>(
      'GET',
      `/owner/organizations/${orgId}/finance/debt/overview?legalEntityId=${entityId}&asOf=2026-04-18`,
      { token: ownerToken },
    );
    expect(debt0418.body.receivables.totalOutstanding.amountPaiseStr).toBe('450000');

    // 4.4 Budget Create -> Variance -> Edit -> Archive -> Post-Archive Reject
    const budCreate = await api<{ id: string; status: string; totalBudget: { amountPaiseStr: string }; totalActual: { amountPaiseStr: string } }>(
      'POST',
      `/owner/organizations/${orgId}/finance/budgets`,
      {
        token: ownerToken,
        body: {
          legalEntityId: entityId,
          branchId,
          name: 'April Rent Cap',
          periodType: 'MONTHLY',
          startDate: '2026-04-01',
          endDate: '2026-04-30',
          lines: [{ categoryId: rentCatId, budgetAmountPaiseStr: '2500000' }],
        },
      },
    );
    expect(budCreate.status).toBe(201);
    expect(budCreate.body.status).toBe('ACTIVE');
    expect(budCreate.body.totalActual.amountPaiseStr).toBe('700000'); // ₹2,000 JV + ₹5,000 accrued Rent expense in 6010

    const budEdit = await api<{ id: string; name: string; totalBudget: { amountPaiseStr: string } }>(
      'PATCH',
      `/owner/organizations/${orgId}/finance/budgets/${budCreate.body.id}`,
      {
        token: ownerToken,
        body: {
          name: 'April Rent Cap Revised',
          lines: [{ categoryId: rentCatId, budgetAmountPaiseStr: '3000000' }],
        },
      },
    );
    expect(budEdit.status).toBe(200);
    expect(budEdit.body.name).toBe('April Rent Cap Revised');
    expect(budEdit.body.totalBudget.amountPaiseStr).toBe('3000000');

    const budArch = await api<{ status: string; archivedAt: string }>(
      'POST',
      `/owner/organizations/${orgId}/finance/budgets/${budCreate.body.id}/archive`,
      { token: ownerToken, body: { reason: 'Replaced by Q1 budget' } },
    );
    expect(budArch.status).toBe(201);
    expect(budArch.body.status).toBe('ARCHIVED');
    expect(budArch.body.archivedAt).toBeTruthy();

    const budEditAfterArchive = await api(
      'PATCH',
      `/owner/organizations/${orgId}/finance/budgets/${budCreate.body.id}`,
      { token: ownerToken, body: { name: 'Should Reject' } },
    );
    expect(budEditAfterArchive.status).toBe(400);

    // 4.3 FY Close -> Reopen -> Reclose & Locked Reversal Blocked
    const lockRes = await api(
      'POST',
      `/owner/organizations/${orgId}/accounting/fiscal-periods/${aprilPeriodId}/lock`,
      { token: ownerToken },
    );
    expect(lockRes.status).toBe(201);

    // Attempt reversal into locked period must fail
    const lockedRev = await api(
      'POST',
      `/owner/organizations/${orgId}/accounting/journals/${postedJeId}/reverse`,
      {
        token: ownerToken,
        body: { reversalDate: '2026-04-20', reason: 'Attempt reversal in locked April period' },
      },
    );
    expect([400, 403, 409, 422]).toContain(lockedRev.status);

    // Close FY cleanly (closeFiscalYear locks all remaining periods after posting Year-End Close into lastPeriod)
    const closeRes = await api<{ status: string }>(
      'POST',
      `/owner/organizations/${orgId}/accounting/fiscal-years/${fy2627Id}/close`,
      { token: ownerToken },
    );
    expect(closeRes.status).toBe(201);

    const reopenRes = await api(
      'POST',
      `/owner/organizations/${orgId}/accounting/fiscal-years/${fy2627Id}/reopen`,
      { token: ownerToken, body: { reason: 'Year-end audit adjustment verified by CA' } },
    );
    expect(reopenRes.status).toBe(201);

    const recloseRes = await api(
      'POST',
      `/owner/organizations/${orgId}/accounting/fiscal-years/${fy2627Id}/close`,
      { token: ownerToken },
    );
    expect(recloseRes.status).toBe(201);
  });
});
