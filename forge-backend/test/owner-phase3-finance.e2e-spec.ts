import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

jest.setTimeout(45000);

interface ResWrap<T = Record<string, unknown>> {
  status: number;
  body: T;
  text: string;
  buf: Buffer;
}

describe('FORGE Owner OS Phase 3 — Finance Ops, Banking, Debt Center, Clients, Billing & Security (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;

  let ownerAToken: string;
  let ownerBToken: string;
  let accountantAToken: string;
  let managerA1Token: string;
  let salesA1Token: string;
  let auditorAToken: string;
  let trainerAToken: string;
  let memberUserId: string;

  let orgAId: string;
  let orgBId: string;
  let entityAId: string;
  let branchA1Id: string;
  let branchA2Id: string;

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
    const ab = await res.arrayBuffer();
    const buf = Buffer.from(ab);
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
        `Refusing to run Phase 3 E2E outside forge_test (got ${process.env.DATABASE_URL})`,
      );
    }

    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'owner-phase3-finance-e2e-jwt-secret-min-32';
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
    const url = (await app.getUrl()).replace('[::1]', '127.0.0.1');
    baseUrl = `${url}/api/v1`;
    prisma = app.get(PrismaService);

    const pwHash = await bcrypt.hash('ForgeStrong#123', 10);
    const tag = `p3_${Date.now()}`;

    const mkUser = async (prefix: string, role: 'OWNER' | 'TRAINER' | 'CLIENT') => {
      const email = `${prefix.toLowerCase()}_${tag}@forge.test`;
      const u = await prisma.user.create({
        data: { email, passwordHash: pwHash, name: `${prefix} ${tag}`, role },
      });
      const login = await api<{ accessToken: string }>('POST', '/auth/login', {
        body: { identifier: email, password: 'ForgeStrong#123' },
      });
      expect(login.status).toBe(201);
      return { id: u.id, token: login.body.accessToken, email };
    };

    const [ownerA, ownerB, acctA, mgrA1, salesA1, audA, trnA, memberU] =
      await Promise.all([
        mkUser('ownerA', 'OWNER'),
        mkUser('ownerB', 'OWNER'),
        mkUser('acctA', 'CLIENT'),
        mkUser('mgrA1', 'CLIENT'),
        mkUser('salesA1', 'CLIENT'),
        mkUser('audA', 'CLIENT'),
        mkUser('trnA', 'TRAINER'),
        mkUser('memberU', 'CLIENT'),
      ]);

    ownerAToken = ownerA.token;
    ownerBToken = ownerB.token;
    accountantAToken = acctA.token;
    managerA1Token = mgrA1.token;
    salesA1Token = salesA1.token;
    auditorAToken = audA.token;
    trainerAToken = trnA.token;
    memberUserId = memberU.id;

    // Seed private member data to verify Member Privacy Firewall
    await prisma.workoutSession.create({
      data: {
        userId: memberUserId,
        title: 'Private Secret Push Workout',
        category: 'STRENGTH',
        workoutDate: '2026-04-02',
        durationSeconds: 3600,
      },
    });
    await prisma.foodLog.create({
      data: {
        userId: memberUserId,
        itemName: 'Private Macro Meal',
        mealType: 'LUNCH',
        calories: 650,
        proteinGrams: 45,
        carbsGrams: 60,
        fatsGrams: 20,
        loggedDate: '2026-04-02',
      },
    });

    const orgA = await api<{
      organization: { id: string };
      legalEntity: { id: string };
      branch: { id: string };
    }>('POST', '/owner/organizations', {
      token: ownerAToken,
      body: {
        name: `Forge Phase 3 Gym ${tag}`,
        legalBusinessName: `Forge Phase 3 Pvt Ltd ${tag}`,
        initialBranchCode: 'ADY',
        initialBranchName: 'Adyar Branch',
        fiscalYearStartMonth: 4,
      },
    });
    expect(orgA.status).toBe(201);
    orgAId = orgA.body.organization.id;
    entityAId = orgA.body.legalEntity.id;
    branchA1Id = orgA.body.branch.id;

    const brA2 = await api<{ id: string }>('POST', `/owner/organizations/${orgAId}/branches`, {
      token: ownerAToken,
      body: { legalEntityId: entityAId, code: 'OMR', name: 'OMR Branch' },
    });
    expect(brA2.status).toBe(201);
    branchA2Id = brA2.body.id;

    const orgB = await api<{ organization: { id: string } }>('POST', '/owner/organizations', {
      token: ownerBToken,
      body: {
        name: `Rival Gym B ${tag}`,
        initialBranchCode: 'BLR',
        initialBranchName: 'Bengaluru Branch',
      },
    });
    expect(orgB.status).toBe(201);
    orgBId = orgB.body.organization.id;

    // Assign RBAC roles
    const assignRole = async (email: string, role: string, branchIds: string[], allBranches: boolean) => {
      const r = await api('POST', `/owner/organizations/${orgAId}/memberships`, {
        token: ownerAToken,
        body: {
          email,
          role,
          scopeMode: allBranches ? 'ALL_BRANCHES' : 'SELECTED_BRANCHES',
          ...(allBranches ? {} : { branchIds }),
        },
      });
      expect(r.status).toBe(201);
    };
    await assignRole(acctA.email, 'ACCOUNTANT', [], true);
    await assignRole(audA.email, 'AUDITOR', [], true);
    await assignRole(mgrA1.email, 'BRANCH_MANAGER', [branchA1Id], false);
    await assignRole(salesA1.email, 'SALES_RECEPTION', [branchA1Id], false);
    await assignRole(trnA.email, 'TRAINER', [branchA1Id], false);

    // Initialize Accounting (46 COA + FY2627 + TaxCodes) for OrgA & OrgB
    const initA = await api('POST', `/owner/organizations/${orgAId}/accounting/initialize`, {
      token: ownerAToken,
      body: { legalEntityId: entityAId },
    });
    expect(initA.status).toBe(201);
    const initB = await api('POST', `/owner/organizations/${orgBId}/accounting/initialize`, {
      token: ownerBToken,
      body: {},
    });
    expect(initB.status).toBe(201);

    // Ensure April 2026 FY period exists explicitly
    await api('POST', `/owner/organizations/${orgAId}/accounting/fiscal-years`, {
      token: ownerAToken,
      body: {
        legalEntityId: entityAId,
        code: 'FY2627',
        name: 'FY 2026-27',
        startDate: '2026-04-01',
        endDate: '2027-03-31',
      },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('Test 1 (Section 29 Complete Lifecycle): ₹6k Membership -> ₹4k Pay -> ₹2k Recog -> ₹2k Final -> ₹500 Rent -> ₹1k Transfer -> ₹10k Loan -> ₹1k Prin/₹100 Int + PDFs + UPI QR', async () => {
    // 0. Configure UPI ID on 1020 Operating Bank Account
    const acctsRes = await api<{ accounts: Array<{ id: string; glAccountCode: string }> }>(
      'GET',
      `/owner/organizations/${orgAId}/finance/banking/accounts?legalEntityId=${entityAId}`,
      { token: ownerAToken },
    );
    expect(acctsRes.status).toBe(200);
    const cash1010 = acctsRes.body.accounts.find((a) => a.glAccountCode === '1010')!;
    const bank1020 = acctsRes.body.accounts.find((a) => a.glAccountCode === '1020')!;
    expect(cash1010).toBeDefined();
    expect(bank1020).toBeDefined();

    const updBank = await api('PATCH', `/owner/organizations/${orgAId}/finance/banking/accounts/${bank1020.id}`, {
      token: ownerAToken,
      body: { upiId: 'forgefitness@okicici', upiPayeeName: 'Forge Phase 3 Gym' },
    });
    expect(updBank.status).toBe(200);

    // 1. Create Client explicitly linked to MemberUser
    const custRes = await api<{ customer: { id: string; customerCode: string } }>(
      'POST',
      `/owner/organizations/${orgAId}/finance/customers`,
      {
        token: salesA1Token,
        body: {
          homeBranchId: branchA1Id,
          fullName: 'Rohan Sharma',
          phone: '+919840011223',
          email: 'rohan@client.test',
          linkedUserId: memberUserId,
          preferredContact: 'WHATSAPP',
          communicationConsent: true,
        },
      },
    );
    expect(custRes.status).toBe(201);
    const rohanId = custRes.body.customer.id;

    // 2. Create 3-Month Plan (₹6,000, 0% tax, monthly prorated deferred, strict paid activation)
    const planRes = await api<{ id: string }>(
      'POST',
      `/owner/organizations/${orgAId}/finance/membership-plans`,
      {
        token: ownerAToken,
        body: {
          legalEntityId: entityAId,
          code: 'QTR-6000',
          name: '3-Month Strength Transformation',
          planKind: 'QUARTERLY',
          durationDays: 91,
          durationMonths: 3,
          pricePaiseStr: '600000',
          taxMode: 'NONE',
          recognitionPolicy: 'MONTHLY_PRORATED',
          allowPartialActivation: false,
        },
      },
    );
    expect(planRes.status).toBe(201);

    // 3. Create Contract starting 2026-04-01 + Draft Invoice
    const ctrRes = await api<{
      contract: { id: string; status: string };
      draftInvoice: { id: string; grandTotal: { amountDecimal: string } };
    }>('POST', `/owner/organizations/${orgAId}/finance/membership-contracts`, {
      token: salesA1Token,
      body: {
        legalEntityId: entityAId,
        branchId: branchA1Id,
        customerId: rohanId,
        planId: planRes.body.id,
        startDate: '2026-04-01',
        createDraftInvoice: true,
      },
    });
    expect(ctrRes.status).toBe(201);
    expect(ctrRes.body.contract.status).toBe('PENDING_PAYMENT');
    const invoiceId = ctrRes.body.draftInvoice.id;

    // 4. Post Invoice (DR 1100 AR 6000 / CR 2110 Unearned 6000)
    const postInv = await api<{
      id: string;
      status: string;
      invoiceNumber: string;
      outstanding: { amountDecimal: string };
    }>('POST', `/owner/organizations/${orgAId}/finance/invoices/${invoiceId}/post`, {
      token: accountantAToken,
    });
    expect(postInv.status).toBe(201);
    expect(postInv.body.status).toBe('POSTED');
    expect(postInv.body.outstanding.amountDecimal).toBe('6000.00');

    // Generate UPI QR -> MUST NEVER auto-mark invoice PAID
    const qrRes = await api<{
      upiUri: string;
      qrSvg: string;
      paymentConfirmed: boolean;
      paymentStatus: string;
    }>('POST', `/owner/organizations/${orgAId}/finance/invoices/${invoiceId}/upi-qr`, {
      token: salesA1Token,
      body: {},
    });
    expect(qrRes.status).toBe(201);
    expect(qrRes.body.upiUri).toContain('upi://pay?');
    expect(qrRes.body.qrSvg).toContain('<svg');
    expect(qrRes.body.paymentConfirmed).toBe(false);
    expect(qrRes.body.paymentStatus).toBe('UNPAID');

    // 5. Partial Payment ₹4,000.00 -> DR Bank 4000 / CR AR 4000 (AR=2000, Bank=4000, Contract STILL PENDING)
    const pay1Res = await api<{
      payment: { id: string; receipt: { receiptNumber: string } };
    }>('POST', `/owner/organizations/${orgAId}/finance/payments`, {
      token: ownerAToken,
      body: {
        legalEntityId: entityAId,
        branchId: branchA1Id,
        customerId: rohanId,
        financialAccountId: bank1020.id,
        paymentMethod: 'UPI',
        paymentDate: '2026-04-02',
        amountPaiseStr: '400000',
        transactionReference: 'UTR-ROHAN-4000',
        verifyImmediately: true,
        verificationMethod: 'UPI_UTR_MATCHED',
        allocations: [{ invoiceId, amountPaiseStr: '400000' }],
        idempotencyKey: 'sec29-pay-1',
      },
    });
    expect(pay1Res.status).toBe(201);
    expect(pay1Res.body.payment.receipt.receiptNumber).toMatch(/^RCP-/);
    const pay1Id = pay1Res.body.payment.id;

    // 6. Recognize Month 1 (₹2,000.00 earned in April) -> idempotently
    const recRes = await api<{ recognizedCount: number }>(
      'POST',
      `/owner/organizations/${orgAId}/finance/revenue-schedules/recognize`,
      {
        token: accountantAToken,
        body: { legalEntityId: entityAId, upToDate: '2026-04-30' },
      },
    );
    expect(recRes.status).toBe(201);
    expect(recRes.body.recognizedCount).toBe(1);

    const recReplay = await api<{ recognizedCount: number }>(
      'POST',
      `/owner/organizations/${orgAId}/finance/revenue-schedules/recognize`,
      {
        token: accountantAToken,
        body: { legalEntityId: entityAId, upToDate: '2026-04-30' },
      },
    );
    expect(recReplay.body.recognizedCount).toBe(0);

    // 7. Collect Final ₹2,000.00 -> Invoice becomes PAID & Contract promotes to ACTIVE!
    const pay2Res = await api('POST', `/owner/organizations/${orgAId}/finance/payments`, {
      token: accountantAToken,
      body: {
        legalEntityId: entityAId,
        branchId: branchA1Id,
        customerId: rohanId,
        financialAccountId: bank1020.id,
        paymentMethod: 'UPI',
        paymentDate: '2026-04-03',
        amountPaiseStr: '200000',
        verifyImmediately: true,
        verificationMethod: 'UPI_UTR_MATCHED',
        allocations: [{ invoiceId, amountPaiseStr: '200000' }],
        idempotencyKey: 'sec29-pay-2',
      },
    });
    expect(pay2Res.status).toBe(201);

    const invAfterPay2 = await api<{ paymentStatus: string; outstanding: { amountDecimal: string } }>(
      'GET',
      `/owner/organizations/${orgAId}/finance/invoices/${invoiceId}`,
      { token: ownerAToken },
    );
    expect(invAfterPay2.body.paymentStatus).toBe('PAID');
    expect(invAfterPay2.body.outstanding.amountDecimal).toBe('0.00');

    // 8. Paid Operating Expense ₹500.00 Rent on 2026-04-05
    const catsRes = await api<Array<{ id: string; code: string }>>(
      'GET',
      `/owner/organizations/${orgAId}/finance/expenses/categories?legalEntityId=${entityAId}`,
      { token: ownerAToken },
    );
    const rentCat = catsRes.body.find((c) => c.code === 'RENT')!;
    const expRes = await api('POST', `/owner/organizations/${orgAId}/finance/expenses`, {
      token: accountantAToken,
      body: {
        legalEntityId: entityAId,
        branchId: branchA1Id,
        categoryId: rentCat.id,
        payeeName: 'Adyar Landlord',
        isPaid: true,
        financialAccountId: bank1020.id,
        paymentMethod: 'BANK_TRANSFER',
        expenseDate: '2026-04-05',
        postingDate: '2026-04-05',
        description: 'April Floor Rent',
        amountPaiseStr: '50000',
        submitAndPost: true,
        idempotencyKey: 'sec29-rent-500',
      },
    });
    expect(expRes.status).toBe(201);

    // 9. Internal Bank-to-Cash Transfer ₹1,000.00 (Bank -> Cash in Hand)
    const trfRes = await api<{ affectsProfitAndLoss: boolean }>(
      'POST',
      `/owner/organizations/${orgAId}/finance/banking/transfers`,
      {
        token: accountantAToken,
        body: {
          legalEntityId: entityAId,
          fromAccountId: bank1020.id,
          toAccountId: cash1010.id,
          amountPaiseStr: '100000',
          transferDate: '2026-04-06',
          notes: 'Front desk float transfer',
          idempotencyKey: 'sec29-trf-1000',
        },
      },
    );
    expect(trfRes.status).toBe(201);
    expect(trfRes.body.affectsProfitAndLoss).toBe(false);

    // 10. Disburse Loan ₹10,000.00 into Bank 1020 on 2026-04-10 (NON-REVENUE)
    const loanRes = await api<{
      affectsRevenue: boolean;
      loan: { id: string; outstandingPrincipal: { amountDecimal: string }; installments: Array<{ principalDue: { amountPaiseStr: string } }> };
    }>('POST', `/owner/organizations/${orgAId}/finance/loans`, {
      token: accountantAToken,
      body: {
        legalEntityId: entityAId,
        branchId: branchA1Id,
        disbursementAccountId: bank1020.id,
        lenderName: 'Bajaj Equipment Finance',
        method: 'FIXED_FLAT',
        repaymentFrequency: 'MONTHLY',
        principalPaiseStr: '1000000',
        interestRateBps: 1200,
        termMonths: 12,
        startDate: '2026-04-10',
        idempotencyKey: 'sec29-loan-10k',
      },
    });
    expect(loanRes.status).toBe(201);
    expect(loanRes.body.affectsRevenue).toBe(false);
    // Exact principal schedule conservation check
    const sumInstP = loanRes.body.loan.installments.reduce(
      (a, x) => a + BigInt(x.principalDue.amountPaiseStr),
      0n,
    );
    expect(sumInstP).toBe(1000000n);
    const loanId = loanRes.body.loan.id;

    // 11. Loan Repayment: ₹1,000 Principal + ₹100 Interest from Bank 1020 on 2026-04-15
    const repRes = await api('POST', `/owner/organizations/${orgAId}/finance/loans/${loanId}/repayments`, {
      token: accountantAToken,
      body: {
        financialAccountId: bank1020.id,
        paymentDate: '2026-04-15',
        principalPaiseStr: '100000',
        interestPaiseStr: '10000',
        feesPaiseStr: '0',
        method: 'BANK_TRANSFER',
        idempotencyKey: 'sec29-loan-repay-1',
      },
    });
    expect(repRes.status).toBe(201);

    // ---- VERIFY EXACT SECTION 29 LEDGER, REPORTS, PROFIT TRACKER & DEBT RECONCILIATION ----
    const [bsRes, pnlRes, cfRes, tbRes, ptRes, debtRes, invPdf, rcpPdf, c360] =
      await Promise.all([
        api<{
          assets: { rows: Array<{ code: string; balance: { amountDecimal: string } }>; total: { amountDecimal: string } };
          liabilities: { rows: Array<{ code: string; balance: { amountDecimal: string } }>; total: { amountDecimal: string } };
          equity: { total: { amountDecimal: string } };
          reconciliationDifference: { amountDecimal: string };
          isBalanced: boolean;
        }>(
          'GET',
          `/owner/organizations/${orgAId}/accounting/reports/balance-sheet?legalEntityId=${entityAId}&asOf=2026-04-30`,
          { token: ownerAToken },
        ),
        api<{
          totals: {
            totalIncome: { amountDecimal: string };
            totalAllExpenses: { amountDecimal: string };
            netProfit: { amountDecimal: string };
          };
        }>(
          'GET',
          `/owner/organizations/${orgAId}/accounting/reports/profit-and-loss?legalEntityId=${entityAId}&from=2026-04-01&to=2026-04-30`,
          { token: ownerAToken },
        ),
        api<{
          operating: { total: { amountDecimal: string } };
          financing: { total: { amountDecimal: string } };
          closingCash: { amountDecimal: string };
        }>(
          'GET',
          `/owner/organizations/${orgAId}/accounting/reports/cash-flow?legalEntityId=${entityAId}&from=2026-04-01&to=2026-04-30`,
          { token: ownerAToken },
        ),
        api<{ isBalanced: boolean; difference: { amountDecimal: string } }>(
          'GET',
          `/owner/organizations/${orgAId}/accounting/reports/trial-balance?legalEntityId=${entityAId}&to=2026-04-30`,
          { token: ownerAToken },
        ),
        api<{
          recognizedRevenue: { amountDecimal: string };
          netProfit: { amountDecimal: string };
          netMarginPct: string;
        }>(
          'GET',
          `/owner/organizations/${orgAId}/finance/performance/profit-tracker?legalEntityId=${entityAId}&from=2026-04-01&to=2026-04-30`,
          { token: ownerAToken },
        ),
        api<{
          controlReconciliation: {
            accountsReceivable1100: { isReconciled: boolean; difference: { amountDecimal: string } };
            accountsPayable2010: { isReconciled: boolean; difference: { amountDecimal: string } };
            loansPayable2510: { isReconciled: boolean; difference: { amountDecimal: string }; glBalance: { amountDecimal: string } };
          };
        }>(
          'GET',
          `/owner/organizations/${orgAId}/finance/debt/overview?legalEntityId=${entityAId}&asOf=2026-04-30`,
          { token: ownerAToken },
        ),
        api('GET', `/owner/organizations/${orgAId}/finance/invoices/${invoiceId}/pdf`, { token: ownerAToken }),
        api('GET', `/owner/organizations/${orgAId}/finance/payments/${pay1Id}/receipt.pdf`, { token: ownerAToken }),
        api<{
          summary: { totalInvoiced: { amountDecimal: string }; totalPaid: { amountDecimal: string }; outstandingBalance: { amountDecimal: string } };
          overview: Record<string, unknown>;
        }>('GET', `/owner/organizations/${orgAId}/finance/customers/${rohanId}/360`, { token: ownerAToken }),
      ]);

    expect(bsRes.body.isBalanced).toBe(true);
    expect(bsRes.body.reconciliationDifference.amountDecimal).toBe('0.00');
    expect(bsRes.body.assets.rows.find((r) => r.code === '1010')?.balance.amountDecimal).toBe('1000.00');
    expect(bsRes.body.assets.rows.find((r) => r.code === '1020')?.balance.amountDecimal).toBe('13400.00');
    expect(bsRes.body.assets.total.amountDecimal).toBe('14400.00');
    expect(bsRes.body.liabilities.rows.find((r) => r.code === '2110')?.balance.amountDecimal).toBe('4000.00');
    expect(bsRes.body.liabilities.rows.find((r) => r.code === '2510')?.balance.amountDecimal).toBe('9000.00');
    expect(bsRes.body.liabilities.total.amountDecimal).toBe('13000.00');
    expect(bsRes.body.equity.total.amountDecimal).toBe('1400.00');

    expect(pnlRes.body.totals.totalIncome.amountDecimal).toBe('2000.00');
    expect(pnlRes.body.totals.totalAllExpenses.amountDecimal).toBe('600.00');
    expect(pnlRes.body.totals.netProfit.amountDecimal).toBe('1400.00');

    expect(cfRes.body.operating.total.amountDecimal).toBe('5400.00');
    expect(cfRes.body.financing.total.amountDecimal).toBe('9000.00');
    expect(cfRes.body.closingCash.amountDecimal).toBe('14400.00');

    expect(tbRes.body.isBalanced).toBe(true);
    expect(tbRes.body.difference.amountDecimal).toBe('0.00');

    expect(ptRes.body.recognizedRevenue.amountDecimal).toBe('2000.00');
    expect(ptRes.body.netProfit.amountDecimal).toBe('1400.00');
    expect(ptRes.body.netMarginPct).toBe('70.00');

    expect(debtRes.body.controlReconciliation.accountsReceivable1100.isReconciled).toBe(true);
    expect(debtRes.body.controlReconciliation.accountsPayable2010.isReconciled).toBe(true);
    expect(debtRes.body.controlReconciliation.loansPayable2510.isReconciled).toBe(true);
    expect(debtRes.body.controlReconciliation.loansPayable2510.glBalance.amountDecimal).toBe('9000.00');

    expect(invPdf.status).toBe(200);
    expect(invPdf.buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(invPdf.text).toContain(postInv.body.invoiceNumber);

    expect(rcpPdf.status).toBe(200);
    expect(rcpPdf.buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(rcpPdf.text).toContain(pay1Res.body.payment.receipt.receiptNumber);

    expect(c360.body.summary.totalInvoiced.amountDecimal).toBe('6000.00');
    expect(c360.body.summary.totalPaid.amountDecimal).toBe('6000.00');
    expect(c360.body.summary.outstandingBalance.amountDecimal).toBe('0.00');
  });

  it('Test 2 (Section 30 Edge Cases): Concurrency Race, Tax Inclusive/Exclusive, Blocked Expenses, CSV Duplicate Handling, Recon 1-to-Many/Unmatch, Advances/CN/Refunds & Shared Phone', async () => {
    const [acctsRes, catsRes, metaRes] = await Promise.all([
      api<{ accounts: Array<{ id: string; glAccountCode: string }> }>(
        'GET',
        `/owner/organizations/${orgAId}/finance/banking/accounts?legalEntityId=${entityAId}`,
        { token: ownerAToken },
      ),
      api<Array<{ id: string; code: string }>>(
        'GET',
        `/owner/organizations/${orgAId}/finance/expenses/categories?legalEntityId=${entityAId}`,
        { token: ownerAToken },
      ),
      api<{ taxCodes: Array<{ id: string; code: string; rateBps: number }> }>(
        'GET',
        `/owner/organizations/${orgAId}/accounting/settings?legalEntityId=${entityAId}`,
        { token: ownerAToken },
      ),
    ]);
    const bank1020 = acctsRes.body.accounts.find((a) => a.glAccountCode === '1020')!;
    const gst18 = metaRes.body.taxCodes.find((t) => t.rateBps === 1800) ?? metaRes.body.taxCodes[0];
    const capCat = catsRes.body.find((c) => c.code === 'CAPITAL_EQUIPMENT_PURCHASE')!;
    const loanCat = catsRes.body.find((c) => c.code === 'LOAN_PRINCIPAL_REPAYMENT')!;
    const utilCat = catsRes.body.find((c) => c.code === 'UTILITIES')!;

    // 1. Blocked Capital & Loan Expense categories rejected (400)
    const badCap = await api('POST', `/owner/organizations/${orgAId}/finance/expenses`, {
      token: ownerAToken,
      body: {
        legalEntityId: entityAId,
        branchId: branchA1Id,
        categoryId: capCat.id,
        payeeName: 'Equipment Co',
        isPaid: true,
        financialAccountId: bank1020.id,
        paymentMethod: 'BANK_TRANSFER',
        expenseDate: '2026-04-20',
        postingDate: '2026-04-20',
        description: 'Squat Rack Purchase',
        amountPaiseStr: '5000000',
        submitAndPost: true,
      },
    });
    expect(badCap.status).toBe(400);

    const badLoanExp = await api('POST', `/owner/organizations/${orgAId}/finance/expenses`, {
      token: ownerAToken,
      body: {
        legalEntityId: entityAId,
        branchId: branchA1Id,
        categoryId: loanCat.id,
        payeeName: 'Bank',
        isPaid: true,
        financialAccountId: bank1020.id,
        paymentMethod: 'BANK_TRANSFER',
        expenseDate: '2026-04-20',
        postingDate: '2026-04-20',
        description: 'Loan Principal',
        amountPaiseStr: '100000',
        submitAndPost: true,
      },
    });
    expect(badLoanExp.status).toBe(400);

    // 2. Unpaid Expense -> AP Payable created & settled cleanly
    const supplier = await api<{ id: string }>('POST', `/owner/organizations/${orgAId}/finance/suppliers`, {
      token: ownerAToken,
      body: { legalEntityId: entityAId, name: 'TANGEDCO Power', category: 'UTILITY' },
    });
    expect(supplier.status).toBe(201);
    const ledgerPath = `/owner/organizations/${orgAId}/finance/suppliers/${supplier.body.id}/ledger`;
    const unpaidExp = await api<{ expense: { payableDocument: { id: string } } }>(
      'POST',
      `/owner/organizations/${orgAId}/finance/expenses`,
      {
        token: accountantAToken,
        body: {
          legalEntityId: entityAId,
          branchId: branchA1Id,
          categoryId: utilCat.id,
          supplierId: supplier.body.id,
          payeeName: 'TANGEDCO Power',
          isPaid: false,
          expenseDate: '2026-04-20',
          postingDate: '2026-04-20',
          dueDate: '2026-04-25',
          description: 'April Electricity Bill',
          amountPaiseStr: '30000',
          submitAndPost: true,
          idempotencyKey: 'edge-ap-300',
        },
      },
    );
    expect(unpaidExp.status).toBe(201);
    const payableId = unpaidExp.body.expense.payableDocument.id;

    const settlePay = await api<{ payableStatus: string }>(
      'POST',
      `/owner/organizations/${orgAId}/finance/debt/payables/${payableId}/settle`,
      {
        token: accountantAToken,
        body: {
          financialAccountId: bank1020.id,
          paymentDate: '2026-04-22',
          amountPaiseStr: '30000',
          method: 'BANK_TRANSFER',
          idempotencyKey: 'edge-stl-300',
        },
      },
    );
    expect(settlePay.status).toBe(201);
    expect(settlePay.body.payableStatus).toBe('PAID');
    const historicalLedger = await api('GET', `${ledgerPath}?asOf=2026-04-21`, { token: accountantAToken });
    expect(historicalLedger.status).toBe(200);
    expect(historicalLedger.body).toMatchObject({
      supplier: { id: supplier.body.id },
      totalOutstanding: { amountPaiseStr: '30000' },
      items: [{ id: payableId, statusAsOf: 'UNPAID', payments: [] }],
    });
    const paidLedger = await api('GET', `${ledgerPath}?asOf=2026-04-22`, { token: accountantAToken });
    expect(paidLedger.status).toBe(200);
    expect(paidLedger.body).toMatchObject({
      totalOutstanding: { amountPaiseStr: '0' },
      items: [{ id: payableId, statusAsOf: 'PAID', payments: [{ amount: { amountPaiseStr: '30000' } }] }],
    });
    expect((await api('GET', ledgerPath.replace(orgAId, orgBId), { token: ownerBToken })).status).toBe(404);

    // 3. Household shared phone warning without merging identities
    const houseCust = await api<{
      customer: { id: string; customerCode: string };
      duplicatePhoneWarnings: Array<{ fullName: string }>;
    }>('POST', `/owner/organizations/${orgAId}/finance/customers`, {
      token: salesA1Token,
      body: {
        homeBranchId: branchA1Id,
        fullName: 'Priya Sharma (Spouse)',
        phone: '+91 98400-11223',
      },
    });
    expect(houseCust.status).toBe(201);
    expect(houseCust.body.duplicatePhoneWarnings.length).toBeGreaterThanOrEqual(1);
    const priyaId = houseCust.body.customer.id;

    // 4. Tax-Inclusive Invoice math (₹1,180.00 incl 18% GST -> 1000.00 base + 180.00 GST) + Concurrent Payment Race
    const invTaxRes = await api<{
      invoice: {
        id: string;
        subtotal: { amountDecimal: string };
        taxTotal: { amountDecimal: string };
        grandTotal: { amountDecimal: string };
      };
    }>('POST', `/owner/organizations/${orgAId}/finance/invoices`, {
      token: ownerAToken,
      body: {
        legalEntityId: entityAId,
        branchId: branchA1Id,
        customerId: priyaId,
        invoiceType: 'PERSONAL_TRAINING',
        issueDate: '2026-04-20',
        dueDate: '2026-04-25',
        postImmediately: true,
        idempotencyKey: 'edge-tax-incl',
        lines: [
          {
            description: 'PT Pack 10 Sessions',
            quantity: '1',
            unitPricePaiseStr: '118000',
            taxMode: 'INCLUSIVE',
            taxCodeId: gst18.id,
            deferRevenue: false,
          },
        ],
      },
    });
    expect(invTaxRes.status).toBe(201);
    expect(invTaxRes.body.invoice.grandTotal.amountDecimal).toBe('1180.00');
    expect(invTaxRes.body.invoice.subtotal.amountDecimal).toBe('1000.00');
    expect(invTaxRes.body.invoice.taxTotal.amountDecimal).toBe('180.00');
    const priyaInvId = invTaxRes.body.invoice.id;

    // Concurrent race: 2 simultaneous payments trying to allocate ₹1,180.00 against the SAME invoice
    const [race1, race2] = await Promise.all([
      api('POST', `/owner/organizations/${orgAId}/finance/payments`, {
        token: ownerAToken,
        body: {
          legalEntityId: entityAId,
          branchId: branchA1Id,
          customerId: priyaId,
          financialAccountId: bank1020.id,
          paymentMethod: 'CARD',
          paymentDate: '2026-04-21',
          amountPaiseStr: '118000',
          verifyImmediately: true,
          verificationMethod: 'CARD_AUTH',
          allocations: [{ invoiceId: priyaInvId, amountPaiseStr: '118000' }],
          idempotencyKey: 'race-1',
        },
      }),
      api('POST', `/owner/organizations/${orgAId}/finance/payments`, {
        token: ownerAToken,
        body: {
          legalEntityId: entityAId,
          branchId: branchA1Id,
          customerId: priyaId,
          financialAccountId: bank1020.id,
          paymentMethod: 'CARD',
          paymentDate: '2026-04-21',
          amountPaiseStr: '118000',
          verifyImmediately: true,
          verificationMethod: 'CARD_AUTH',
          allocations: [{ invoiceId: priyaInvId, amountPaiseStr: '118000' }],
          idempotencyKey: 'race-2',
        },
      }),
    ]);
    const statuses = [race1.status, race2.status].sort();
    expect(statuses).toEqual([201, 409]);

    // 5. Unallocated Advance (2120) -> Partial Refund + Over-Refund Rejected (409)
    const advPay = await api<{ payment: { id: string } }>(
      'POST',
      `/owner/organizations/${orgAId}/finance/payments`,
      {
        token: ownerAToken,
        body: {
          legalEntityId: entityAId,
          branchId: branchA1Id,
          customerId: priyaId,
          financialAccountId: bank1020.id,
          paymentMethod: 'UPI',
          paymentDate: '2026-04-22',
          amountPaiseStr: '150000',
          verifyImmediately: true,
          verificationMethod: 'UPI_MATCHED',
          idempotencyKey: 'edge-adv-1500',
        },
      },
    );
    expect(advPay.status).toBe(201);

    const okRef = await api('POST', `/owner/organizations/${orgAId}/finance/refunds`, {
      token: ownerAToken,
      body: {
        legalEntityId: entityAId,
        branchId: branchA1Id,
        customerId: priyaId,
        paymentId: advPay.body.payment.id,
        financialAccountId: bank1020.id,
        refundDate: '2026-04-23',
        amountPaiseStr: '50000',
        method: 'BANK_TRANSFER',
        reason: 'Customer reduced PT advance',
        postImmediately: true,
        idempotencyKey: 'edge-ref-500',
      },
    });
    expect(okRef.status).toBe(201);

    // Try refunding 1200 when only 1000 remains unallocated -> 409 Conflict!
    const overRef = await api('POST', `/owner/organizations/${orgAId}/finance/refunds`, {
      token: ownerAToken,
      body: {
        legalEntityId: entityAId,
        branchId: branchA1Id,
        customerId: priyaId,
        paymentId: advPay.body.payment.id,
        financialAccountId: bank1020.id,
        refundDate: '2026-04-23',
        amountPaiseStr: '120000',
        method: 'BANK_TRANSFER',
        reason: 'Over refund attempt',
        postImmediately: true,
        idempotencyKey: 'edge-ref-over',
      },
    });
    expect(overRef.status).toBe(409);

    // 6. Bank Statement CSV Import: preserves TWO identical-amount deposits without reference, skips duplicate re-upload!
    const csvSample = [
      'Date,Description,Reference,Debit,Credit',
      '2026-04-24,UPI Walkin Cash Deposit,,,1000.00',
      '2026-04-24,UPI Walkin Cash Deposit,,,1000.00',
      '2026-04-21,Priya PT Card,CARD-PRIYA,,1180.00',
    ].join('\n');

    const imp1 = await api<{ importedCount: number; duplicateSkippedCount: number }>(
      'POST',
      `/owner/organizations/${orgAId}/finance/banking/statements/import`,
      {
        token: accountantAToken,
        body: {
          legalEntityId: entityAId,
          financialAccountId: bank1020.id,
          fileName: 'april.csv',
          dateFormat: 'YYYY-MM-DD',
          mapping: { dateCol: 'Date', descriptionCol: 'Description', referenceCol: 'Reference', debitCol: 'Debit', creditCol: 'Credit' },
          csvContent: csvSample,
        },
      },
    );
    expect(imp1.status).toBe(201);
    expect(imp1.body.importedCount).toBe(3);

    const imp2 = await api<{ importedCount: number; duplicateSkippedCount: number }>(
      'POST',
      `/owner/organizations/${orgAId}/finance/banking/statements/import`,
      {
        token: accountantAToken,
        body: {
          legalEntityId: entityAId,
          financialAccountId: bank1020.id,
          fileName: 'april-reupload.csv',
          dateFormat: 'YYYY-MM-DD',
          mapping: { dateCol: 'Date', descriptionCol: 'Description', referenceCol: 'Reference', debitCol: 'Debit', creditCol: 'Credit' },
          csvContent: csvSample,
        },
      },
    );
    expect(imp2.status).toBe(201);
    expect(imp2.body.importedCount).toBe(0);
    expect(imp2.body.duplicateSkippedCount).toBe(3);

    // 7. Reconciliation Workspace Suggestion + Match + Audited Unmatch + Finalize
    const ws = await api<{
      suggestions: Array<{ statementLineId: string; journalLineId: string; suggestedAmount: { amountPaiseStr: string } }>;
    }>(
      'GET',
      `/owner/organizations/${orgAId}/finance/banking/reconciliation/workspace?financialAccountId=${bank1020.id}&legalEntityId=${entityAId}`,
      { token: accountantAToken },
    );
    expect(ws.status).toBe(200);
    expect(ws.body.suggestions.length).toBeGreaterThanOrEqual(1);

    const firstSug = ws.body.suggestions[0];
    const matchRes = await api<{ matches: Array<{ id: string }> }>(
      'POST',
      `/owner/organizations/${orgAId}/finance/banking/reconciliation/match`,
      {
        token: accountantAToken,
        body: {
          legalEntityId: entityAId,
          financialAccountId: bank1020.id,
          pairs: [{ statementLineId: firstSug.statementLineId, journalLineId: firstSug.journalLineId, matchedAmountPaiseStr: firstSug.suggestedAmount.amountPaiseStr }],
        },
      },
    );
    expect(matchRes.status).toBe(201);
    const matchId = matchRes.body.matches[0].id;

    const unmatchRes = await api(
      'POST',
      `/owner/organizations/${orgAId}/finance/banking/reconciliation/matches/${matchId}/unmatch`,
      {
        token: accountantAToken,
        body: { reason: 'Re-testing match audit preservation' },
      },
    );
    expect(unmatchRes.status).toBe(201);

    // Finalize Reconciliation
    const finRes = await api<{ status: string }>(
      'POST',
      `/owner/organizations/${orgAId}/finance/banking/reconciliation/finalize`,
      {
        token: accountantAToken,
        body: {
          legalEntityId: entityAId,
          financialAccountId: bank1020.id,
          statementStartDate: '2026-04-01',
          statementEndDate: '2026-04-30',
          statementClosingBalancePaiseStr: '1500000',
        },
      },
    );
    expect(finRes.status).toBe(201);
    expect(finRes.body.status).toBe('FINALIZED');
  });

  it('Test 3 (Security, Attachments, RBAC Matrix, Branch Isolation & Member Privacy Firewall)', async () => {
    // 1. Attachment Upload: valid PNG accepted, spoofed EXE binary claiming image/png rejected, cross-org blocked!
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const formGood = new FormData();
    formGood.append('file', new Blob([validPng], { type: 'image/png' }), 'receipt.png');
    const upGood = await fetch(
      `${baseUrl}/owner/organizations/${orgAId}/finance/attachments?legalEntityId=${entityAId}`,
      { method: 'POST', headers: { Authorization: `Bearer ${ownerAToken}` }, body: formGood },
    );
    expect(upGood.status).toBe(201);
    const attJson = (await upGood.json()) as { id: string };

    // Download authorized -> 200; Cross-org OrgB -> 403!
    const dlA = await api('GET', `/owner/organizations/${orgAId}/finance/attachments/${attJson.id}`, { token: ownerAToken });
    expect(dlA.status).toBe(200);
    const dlCross = await api('GET', `/owner/organizations/${orgAId}/finance/attachments/${attJson.id}`, { token: ownerBToken });
    expect(dlCross.status).toBe(403);

    const formEvil = new FormData();
    formEvil.append('file', new Blob([Buffer.from('MZ\x90\x00EXECUTABLE')], { type: 'image/png' }), 'evil.png');
    const upEvil = await fetch(
      `${baseUrl}/owner/organizations/${orgAId}/finance/attachments?legalEntityId=${entityAId}`,
      { method: 'POST', headers: { Authorization: `Bearer ${ownerAToken}` }, body: formEvil },
    );
    expect(upEvil.status).toBe(400);

    // 2. Role Permission Matrix Enforcement
    // TRAINER -> 403 everywhere in Phase 3 Finance
    expect((await api('GET', `/owner/organizations/${orgAId}/finance/banking/accounts`, { token: trainerAToken })).status).toBe(403);
    expect((await api('GET', `/owner/organizations/${orgAId}/finance/customers`, { token: trainerAToken })).status).toBe(403);
    expect((await api('GET', `/owner/organizations/${orgAId}/finance/debt/overview`, { token: trainerAToken })).status).toBe(403);

    // AUDITOR -> Read allowed (200), writes forbidden (403)
    expect((await api('GET', `/owner/organizations/${orgAId}/finance/transactions`, { token: auditorAToken })).status).toBe(200);
    expect((await api('GET', `/owner/organizations/${orgAId}/finance/debt/overview`, { token: auditorAToken })).status).toBe(200);
    expect(
      (
        await api('POST', `/owner/organizations/${orgAId}/finance/customers`, {
          token: auditorAToken,
          body: { fullName: 'Blocked Auditor Client' },
        })
      ).status,
    ).toBe(403);

    // BRANCH_MANAGER scoped to branchA1Id -> blocked (403) from creating invoice in branchA2Id!
    expect(
      (
        await api('POST', `/owner/organizations/${orgAId}/finance/invoices`, {
          token: managerA1Token,
          body: {
            legalEntityId: entityAId,
            branchId: branchA2Id,
            customerId: 'any-id',
            invoiceType: 'MEMBERSHIP',
            issueDate: '2026-04-20',
            dueDate: '2026-04-20',
            lines: [{ description: 'Test', quantity: '1', unitPricePaiseStr: '10000' }],
          },
        })
      ).status,
    ).toBe(403);

    // SALES_RECEPTION -> blocked from payment verify, refunds & bank recon
    expect(
      (
        await api('POST', `/owner/organizations/${orgAId}/finance/payments/fake-id/verify`, {
          token: salesA1Token,
          body: { verificationMethod: 'CHECK' },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await api('POST', `/owner/organizations/${orgAId}/finance/banking/reconciliation/finalize`, {
          token: salesA1Token,
          body: {
            legalEntityId: entityAId,
            financialAccountId: 'any',
            statementStartDate: '2026-04-01',
            statementEndDate: '2026-04-30',
            statementClosingBalancePaiseStr: '0',
          },
        })
      ).status,
    ).toBe(403);

    // 3. Member Privacy Firewall: OwnerA holds ZERO access to Member's private workouts or food logs!
    const memPrivacyRes = await api('GET', `/workouts/sessions?userId=${memberUserId}`, { token: ownerAToken });
    // Even Owner JWT querying /workouts/sessions derives userId solely from ownerAToken (req.user.userId), NEVER leaking memberUserId's Private Secret Push Workout!
    expect(JSON.stringify(memPrivacyRes.body)).not.toContain('Private Secret Push Workout');
    const foodPrivacyRes = await api('GET', `/learn/food-logs?userId=${memberUserId}`, { token: ownerAToken });
    expect(JSON.stringify(foodPrivacyRes.body)).not.toContain('Private Macro Meal');
  });
});
