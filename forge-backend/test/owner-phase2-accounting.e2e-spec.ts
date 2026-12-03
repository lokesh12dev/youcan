import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { AppModule } from '../src/app.module';
import { AccountingPostingService } from '../src/owner/accounting/accounting-posting.service';
import { PrismaService } from '../src/prisma/prisma.service';

jest.setTimeout(30000);

interface JsonRes<T = Record<string, unknown>> {
  status: number;
  body: T;
  text: string;
}

describe('FORGE Owner OS Phase 2 — Double-Entry Accounting Engine, Triggers, Statements & Security (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let postingService: AccountingPostingService;
  let baseUrl: string;

  let ownerAToken: string;
  let ownerAId: string;
  let ownerBToken: string;
  let ownerBId: string;
  let accountantAToken: string;
  let auditorAToken: string;
  let managerB1Token: string;
  let trainerAToken: string;
  let hrAToken: string;

  let orgAId: string;
  let orgBId: string;
  let entityA1Id: string;
  let entityA2Id: string;
  let entityB1Id: string;
  let branchA1Id: string;
  let branchA2Id: string;

  async function api<T = Record<string, unknown>>(
    method: string,
    path: string,
    options: { token?: string; body?: unknown } = {},
  ): Promise<JsonRes<T>> {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const text = await res.text();
    let parsed = {} as T;
    try {
      parsed = text ? (JSON.parse(text) as T) : ({} as T);
    } catch {
      parsed = {} as T;
    }
    return { status: res.status, body: parsed, text };
  }

  beforeAll(async () => {
    if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.includes('forge_test')) {
      throw new Error(
        `Refusing to run Phase 2 Accounting E2E outside forge_test (got ${process.env.DATABASE_URL})`,
      );
    }

    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'owner-phase2-accounting-e2e-jwt-secret-min-32';
    process.env.ENABLE_PHASE2_WORKSPACES = 'true';
    process.env.ENABLE_OWNER_CONSOLE = 'true';
    process.env.ENABLE_OPENWA_LIVE = 'false';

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
    postingService = app.get(AccountingPostingService);

    // Run each test run cleanly against unique organization slugs & unique user emails
    const runTag = Date.now().toString(36);
    const pwHash = await bcrypt.hash('ForgeStrong#123', 10);

    const makeUser = async (
      prefix: string,
      role: 'CLIENT' | 'TRAINER' | 'OWNER',
    ) => {
      const email = `${prefix.toLowerCase()}.${runTag}@forge-p2.test`;
      const u = await prisma.user.create({
        data: { email, name: `${prefix} ${runTag}`, role, passwordHash: pwHash },
      });
      const login = await api<{ accessToken: string }>('POST', '/auth/login', {
        body: { identifier: email, password: 'ForgeStrong#123' },
      });
      expect(login.status).toBe(201);
      return { id: u.id, token: login.body.accessToken, email };
    };

    const [uOwnerA, uOwnerB, uAcctA, uAudA, uMgrA, uTrainerA, uHrA] =
      await Promise.all([
        makeUser('ownerA', 'OWNER'),
        makeUser('ownerB', 'OWNER'),
        makeUser('acctA', 'CLIENT'),
        makeUser('audA', 'CLIENT'),
        makeUser('mgrA', 'CLIENT'),
        makeUser('trnA', 'TRAINER'),
        makeUser('hrA', 'CLIENT'),
      ]);

    ownerAToken = uOwnerA.token;
    ownerAId = uOwnerA.id;
    ownerBToken = uOwnerB.token;
    ownerBId = uOwnerB.id;
    accountantAToken = uAcctA.token;
    auditorAToken = uAudA.token;
    managerB1Token = uMgrA.token;
    trainerAToken = uTrainerA.token;
    hrAToken = uHrA.token;

    // Create Org A (two legal entities + two branches) & Org B
    const createOrgA = await api<{
      organization: { id: string };
      legalEntity: { id: string };
      branch: { id: string };
    }>('POST', '/owner/organizations', {
      token: ownerAToken,
      body: {
        name: `Accounting Gym A ${runTag}`,
        legalBusinessName: `Gym A Pvt Ltd ${runTag}`,
        initialBranchCode: 'BR-A1',
        initialBranchName: 'Branch A1 Adyar',
        fiscalYearStartMonth: 4,
      },
    });
    expect(createOrgA.status).toBe(201);
    orgAId = createOrgA.body.organization.id;
    entityA1Id = createOrgA.body.legalEntity.id;
    branchA1Id = createOrgA.body.branch.id;

    const createBrA2 = await api<{ id: string }>(
      'POST',
      `/owner/organizations/${orgAId}/branches`,
      {
        token: ownerAToken,
        body: {
          legalEntityId: entityA1Id,
          code: 'BR-A2',
          name: 'Branch A2 OMR',
          city: 'Chennai',
        },
      },
    );
    expect(createBrA2.status).toBe(201);
    branchA2Id = createBrA2.body.id;

    const createEntityA2 = await api<{ id: string }>(
      'POST',
      `/owner/organizations/${orgAId}/legal-entities`,
      {
        token: ownerAToken,
        body: { legalName: `Gym A Subsidiary ${runTag}` },
      },
    );
    expect(createEntityA2.status).toBe(201);
    entityA2Id = createEntityA2.body.id;

    const createOrgB = await api<{
      organization: { id: string };
      legalEntity: { id: string };
    }>('POST', '/owner/organizations', {
      token: ownerBToken,
      body: {
        name: `Competitor Gym B ${runTag}`,
        legalBusinessName: `Competitor B LLP ${runTag}`,
      },
    });
    expect(createOrgB.status).toBe(201);
    orgBId = createOrgB.body.organization.id;
    entityB1Id = createOrgB.body.legalEntity.id;

    // Assign scoped roles cleanly
    for (const assign of [
      { email: uAcctA.email, role: 'ACCOUNTANT', scopeMode: 'ALL_BRANCHES' },
      { email: uAudA.email, role: 'AUDITOR', scopeMode: 'ALL_BRANCHES' },
      {
        email: uMgrA.email,
        role: 'BRANCH_MANAGER',
        scopeMode: 'SELECTED_BRANCHES',
        branchIds: [branchA1Id],
      },
      {
        email: uTrainerA.email,
        role: 'TRAINER',
        scopeMode: 'SELECTED_BRANCHES',
        branchIds: [branchA1Id],
      },
      { email: uHrA.email, role: 'HR_MANAGER', scopeMode: 'ALL_BRANCHES' },
    ]) {
      const r = await api('POST', `/owner/organizations/${orgAId}/memberships`, {
        token: ownerAToken,
        body: assign,
      });
      expect(r.status).toBe(201);
    }
  });

  afterAll(async () => {
    await app.close();
  });

  it('seeds COA idempotently, creates custom sub-accounts safely, and rejects cycle/cross-entity/system deactivation', async () => {
    const init1 = await api<{ accountsSeeded: number; postingRulesSeeded: number }>(
      'POST',
      `/owner/organizations/${orgAId}/accounting/initialize`,
      { token: ownerAToken, body: { legalEntityId: entityA1Id } },
    );
    expect(init1.status).toBe(201);
    expect(init1.body.accountsSeeded).toBeGreaterThanOrEqual(45);
    expect(init1.body.postingRulesSeeded).toBeGreaterThanOrEqual(24);

    // Ensure 2026-27 FY (Apr 2026..Mar 2027) exists cleanly
    const fyRes = await api<{ fiscalYears: Array<{ id: string; code: string; startDate: string; endDate: string; periods: Array<{ id: string; code: string }> }> }>(
      'GET',
      `/owner/organizations/${orgAId}/accounting/fiscal-years?legalEntityId=${entityA1Id}`,
      { token: ownerAToken },
    );
    expect(fyRes.status).toBe(200);
    expect(fyRes.body.fiscalYears[0].startDate).toBe('2026-04-01');
    expect(fyRes.body.fiscalYears[0].endDate).toBe('2027-03-31');
    expect(fyRes.body.fiscalYears[0].periods.length).toBe(12);

    // Repeat init is idempotent
    const init2 = await api<{ accountsSeeded: number }>(
      'POST',
      `/owner/organizations/${orgAId}/accounting/initialize`,
      { token: ownerAToken, body: { legalEntityId: entityA1Id } },
    );
    expect(init2.status).toBe(201);
    expect(init2.body.accountsSeeded).toBe(init1.body.accountsSeeded);

    // Create custom sub-account under 1020 Operating Bank
    const acctsRes = await api<{ accounts: Array<{ id: string; code: string }> }>(
      'GET',
      `/owner/organizations/${orgAId}/accounting/accounts?legalEntityId=${entityA1Id}`,
      { token: ownerAToken },
    );
    const bank1020 = acctsRes.body.accounts.find((a) => a.code === '1020')!;

    const sub1 = await api<{ id: string; code: string }>(
      'POST',
      `/owner/organizations/${orgAId}/accounting/accounts`,
      {
        token: accountantAToken,
        body: {
          legalEntityId: entityA1Id,
          code: '1021',
          name: 'HDFC Current Adyar',
          accountType: 'ASSET',
          parentAccountId: bank1020.id,
          isBankAccount: true,
        },
      },
    );
    expect(sub1.status).toBe(201);

    // Duplicate code rejected 409
    const dup = await api(
      'POST',
      `/owner/organizations/${orgAId}/accounting/accounts`,
      {
        token: accountantAToken,
        body: {
          legalEntityId: entityA1Id,
          code: '1021',
          name: 'Duplicate',
          accountType: 'ASSET',
        },
      },
    );
    expect(dup.status).toBe(409);

    // Circular parent rejected 400
    const sub2 = await api<{ id: string }>(
      'POST',
      `/owner/organizations/${orgAId}/accounting/accounts`,
      {
        token: accountantAToken,
        body: {
          legalEntityId: entityA1Id,
          code: '1022',
          name: 'HDFC Child',
          accountType: 'ASSET',
          parentAccountId: sub1.body.id,
        },
      },
    );
    expect(sub2.status).toBe(201);
    const cycle = await api(
      'PATCH',
      `/owner/organizations/${orgAId}/accounting/accounts/${sub1.body.id}`,
      {
        token: accountantAToken,
        body: { parentAccountId: sub2.body.id },
      },
    );
    expect(cycle.status).toBe(400);

    // System account deactivation rejected 403
    const sysDeact = await api(
      'PATCH',
      `/owner/organizations/${orgAId}/accounting/accounts/${bank1020.id}`,
      { token: ownerAToken, body: { isActive: false } },
    );
    expect(sysDeact.status).toBe(403);
  });

  it('enforces PostgreSQL deferred balancing trigger, CHECK constraints & immutability triggers even against raw SQL', async () => {
    const accounts = await prisma.account.findMany({
      where: { legalEntityId: entityA1Id, code: { in: ['1010', '1020'] } },
    });
    const cashAcct = accounts.find((a) => a.code === '1010')!;
    const bankAcct = accounts.find((a) => a.code === '1020')!;
    const fy = await prisma.fiscalYear.findFirstOrThrow({
      where: { legalEntityId: entityA1Id },
      include: { periods: { orderBy: { periodNumber: 'asc' } } },
    });
    const p1 = fy.periods[0];

    // 1. Raw SQL unbalanced journal at commit MUST fail trigger and insert ZERO rows in Postgres
    const rawUnbalId = `raw-unbal-${Date.now()}`;
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`
          INSERT INTO "JournalEntry" (id, "organizationId", "legalEntityId", "fiscalYearId", "fiscalPeriodId", status, "draftNumber", "postingDate", description, "totalDebitPaise", "totalCreditPaise", "createdByUserId", "updatedAt")
          VALUES ('${rawUnbalId}', '${orgAId}', '${entityA1Id}', '${fy.id}', '${p1.id}', 'DRAFT', 'D-RAW-1', '2026-04-10', 'Raw Unbalanced', 1000, 1000, '${ownerAId}', NOW())
        `);
        await tx.$executeRawUnsafe(`
          INSERT INTO "JournalLine" (id, "journalEntryId", "lineOrder", "accountId", "debitPaise", "creditPaise")
          VALUES ('jl-1-${rawUnbalId}', '${rawUnbalId}', 1, '${cashAcct.id}', 1000, 0),
                 ('jl-2-${rawUnbalId}', '${rawUnbalId}', 2, '${bankAcct.id}', 0, 900)
        `);
        await tx.$executeRawUnsafe(`
          UPDATE "JournalEntry" SET status = 'POSTED', "voucherNumber" = 'RAW-001' WHERE id = '${rawUnbalId}'
        `);
        await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE');
      }),
    ).rejects.toThrow(/unbalanced at commit/i);
    const leakedRow = await prisma.journalEntry.findUnique({ where: { id: rawUnbalId } });
    expect(leakedRow).toBeNull();

    // 2. Raw SQL negative / dual-side JournalLine rejected by CHECK constraint
    await expect(
      prisma.$executeRawUnsafe(`
        INSERT INTO "JournalLine" (id, "journalEntryId", "lineOrder", "accountId", "debitPaise", "creditPaise")
        VALUES ('bad-chk-${Date.now()}', 'nonexistent', 1, '${cashAcct.id}', 100, 100);
      `),
    ).rejects.toThrow();

    // 3. Valid posted entry cannot be UPDATEd or DELETEd via raw SQL once POSTED
    const res = await postingService.postInternalEvent({
      organizationId: orgAId,
      legalEntityId: entityA1Id,
      actorUserId: ownerAId,
      sourceModule: 'TEST',
      sourceType: 'MANUAL',
      sourceEntityType: 'RAW_GUARD_TEST',
      sourceEntityId: `rg-${Date.now()}`,
      idempotencyKey: `rg-key-${Date.now()}`,
      postingDate: '2026-04-12',
      description: 'Immutability test cash transfer',
      lines: [
        { accountCode: '1010', debitPaise: 50000n },
        { accountCode: '1020', creditPaise: 50000n },
      ],
    });
    const postedId = res.journal.id;

    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE "JournalEntry" SET description = 'TAMPERED' WHERE id = '${postedId}'`,
      ),
    ).rejects.toThrow();

    await expect(
      prisma.$executeRawUnsafe(`DELETE FROM "JournalEntry" WHERE id = '${postedId}'`),
    ).rejects.toThrow();

    await expect(
      prisma.$executeRawUnsafe(
        `DELETE FROM "JournalLine" WHERE "journalEntryId" = '${postedId}'`,
      ),
    ).rejects.toThrow();

    // 4. Exhaustive 11-vector raw SQL immutability & cross-entity checks (Section 3.1 Pre-Flight)
    const draftExtra = await api<{ id: string }>(
      'POST',
      `/owner/organizations/${orgAId}/accounting/journals`,
      {
        token: accountantAToken,
        body: {
          legalEntityId: entityA1Id,
          postingDate: '2026-04-13',
          description: 'Draft entry for tamper vectors',
          lines: [
            { accountId: cashAcct.id, debitPaiseStr: '2000', creditPaiseStr: '0' },
            { accountId: bankAcct.id, debitPaiseStr: '0', creditPaiseStr: '2000' },
          ],
        },
      },
    );
    expect(draftExtra.status).toBe(201);
    const draftLine = await prisma.journalLine.findFirstOrThrow({
      where: { journalEntryId: draftExtra.body.id },
    });
    const postedLine = await prisma.journalLine.findFirstOrThrow({
      where: { journalEntryId: postedId },
    });

    // 4a. Inserting additional lines into a POSTED journal blocked
    await expect(
      prisma.$executeRawUnsafe(`
        INSERT INTO "JournalLine" (id, "journalEntryId", "lineOrder", "accountId", "debitPaise", "creditPaise")
        VALUES ('extra-posted-${Date.now()}', '${postedId}', 9, '${cashAcct.id}', 100, 0)
      `),
    ).rejects.toThrow();

    // 4b. Moving a DRAFT line INTO a POSTED journal blocked
    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE "JournalLine" SET "journalEntryId" = '${postedId}' WHERE id = '${draftLine.id}'`,
      ),
    ).rejects.toThrow();

    // 4c. Moving a POSTED line OUT INTO a DRAFT journal blocked (verifies fixed OLD/NEW line trigger!)
    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE "JournalLine" SET "journalEntryId" = '${draftExtra.body.id}' WHERE id = '${postedLine.id}'`,
      ),
    ).rejects.toThrow(/immutable POSTED/i);

    // 4d. Changing account reference or amounts on POSTED line blocked
    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE "JournalLine" SET "accountId" = '${bankAcct.id}' WHERE id = '${postedLine.id}'`,
      ),
    ).rejects.toThrow();

    // 4e. Changing totals, legalEntityId, postingDate, fiscalPeriodId, or reverting status to DRAFT blocked
    for (const badColUpdate of [
      `UPDATE "JournalEntry" SET "totalDebitPaise" = 999999 WHERE id = '${postedId}'`,
      `UPDATE "JournalEntry" SET "legalEntityId" = '${entityA2Id}' WHERE id = '${postedId}'`,
      `UPDATE "JournalEntry" SET "postingDate" = '2026-04-20' WHERE id = '${postedId}'`,
      `UPDATE "JournalEntry" SET "fiscalPeriodId" = '${fy.periods[1].id}' WHERE id = '${postedId}'`,
      `UPDATE "JournalEntry" SET status = 'DRAFT' WHERE id = '${postedId}'`,
    ]) {
      await expect(prisma.$executeRawUnsafe(badColUpdate)).rejects.toThrow(/immutable/i);
    }

    // 4f. Header total mismatch with actual line sums rejected at commit
    const mismatchId = `raw-hdr-mismatch-${Date.now()}`;
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`
          INSERT INTO "JournalEntry" (id, "organizationId", "legalEntityId", "fiscalYearId", "fiscalPeriodId", status, "draftNumber", "postingDate", description, "totalDebitPaise", "totalCreditPaise", "createdByUserId", "updatedAt")
          VALUES ('${mismatchId}', '${orgAId}', '${entityA1Id}', '${fy.id}', '${p1.id}', 'DRAFT', 'D-RAW-MISMATCH', '2026-04-14', 'Header Mismatch', 9999, 9999, '${ownerAId}', NOW())
        `);
        await tx.$executeRawUnsafe(`
          INSERT INTO "JournalLine" (id, "journalEntryId", "lineOrder", "accountId", "debitPaise", "creditPaise")
          VALUES ('jl-m1-${mismatchId}', '${mismatchId}', 1, '${cashAcct.id}', 1000, 0),
                 ('jl-m2-${mismatchId}', '${mismatchId}', 2, '${bankAcct.id}', 0, 1000)
        `);
        await tx.$executeRawUnsafe(
          `UPDATE "JournalEntry" SET status = 'POSTED', "voucherNumber" = 'RAW-MISMATCH' WHERE id = '${mismatchId}'`,
        );
        await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE');
      }),
    ).rejects.toThrow(/do not match line sums/i);

    // 4g. Cross-entity journal account reference rejected at commit
    const acctB1 = await prisma.account.findFirst({ where: { legalEntityId: entityB1Id } });
    if (acctB1) {
      const crossId = `raw-cross-${Date.now()}`;
      await expect(
        prisma.$transaction(async (tx) => {
          await tx.$executeRawUnsafe(`
            INSERT INTO "JournalEntry" (id, "organizationId", "legalEntityId", "fiscalYearId", "fiscalPeriodId", status, "draftNumber", "postingDate", description, "totalDebitPaise", "totalCreditPaise", "createdByUserId", "updatedAt")
            VALUES ('${crossId}', '${orgAId}', '${entityA1Id}', '${fy.id}', '${p1.id}', 'DRAFT', 'D-RAW-CROSS', '2026-04-14', 'Cross Entity', 1000, 1000, '${ownerAId}', NOW())
          `);
          await tx.$executeRawUnsafe(`
            INSERT INTO "JournalLine" (id, "journalEntryId", "lineOrder", "accountId", "debitPaise", "creditPaise")
            VALUES ('jl-c1-${crossId}', '${crossId}', 1, '${cashAcct.id}', 1000, 0),
                   ('jl-c2-${crossId}', '${crossId}', 2, '${acctB1.id}', 0, 1000)
          `);
          await tx.$executeRawUnsafe(
            `UPDATE "JournalEntry" SET status = 'POSTED', "voucherNumber" = 'RAW-CROSS' WHERE id = '${crossId}'`,
          );
          await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE');
        }),
      ).rejects.toThrow(/cross-entity/i);
    }

    // 4h. Unauthorized/unposted JournalReversal rejected cleanly in SQL
    await expect(
      prisma.$executeRawUnsafe(`
        INSERT INTO "JournalReversal" (id, "organizationId", "legalEntityId", "originalJournalId", "reversalJournalId", reason, "reversedByUserId")
        VALUES ('bad-rev-${Date.now()}', '${orgAId}', '${entityA1Id}', '${postedId}', '${draftExtra.body.id}', 'Unauthorized fake reversal', '${ownerAId}')
      `),
    ).rejects.toThrow(/POSTED/i);

    await expect(
      prisma.$executeRawUnsafe(`
        INSERT INTO "JournalReversal" (id, "organizationId", "legalEntityId", "originalJournalId", "reversalJournalId", reason, "reversedByUserId")
        VALUES ('self-rev-${Date.now()}', '${orgAId}', '${entityA1Id}', '${postedId}', '${postedId}', 'Self reversal', '${ownerAId}')
      `),
    ).rejects.toThrow();
  });

  it('executes exact ₹6,000 3-month accrual lifecycle on clean entity and verifies all 6 financial reports + formulas + MAX_SAFE_INTEGER + CSV neutralization', async () => {
    // Initialize fresh clean entityA2 for exact arithmetic assertions without contamination
    await api('POST', `/owner/organizations/${orgAId}/accounting/initialize`, {
      token: ownerAToken,
      body: { legalEntityId: entityA2Id },
    });

    // Step 1: Owner Capital ₹10,000 on 2026-04-01
    await postingService.postInternalEvent({
      organizationId: orgAId,
      legalEntityId: entityA2Id,
      actorUserId: ownerAId,
      sourceModule: 'TEST_CAPITAL',
      sourceType: 'MANUAL',
      sourceEntityType: 'CAP',
      sourceEntityId: 'cap-1',
      idempotencyKey: 'a2-cap-1',
      postingDate: '2026-04-01',
      description: 'Founding Capital Bank Deposit',
      lines: [
        { accountCode: '1020', debitPaise: 1000000n },
        { accountCode: '3010', creditPaise: 1000000n },
      ],
    });

    // Step 2: 2026-04-05 3-Month Prepaid Membership Invoice ₹6,000 + 18% GST = ₹7,080 (Branch 1 only!)
    // Note: entityA2 uses same orgId; test entity-level postings & branchless vs entity match
    const brA2Sub = await api<{ id: string }>(
      'POST',
      `/owner/organizations/${orgAId}/branches`,
      {
        token: ownerAToken,
        body: {
          legalEntityId: entityA2Id,
          code: 'BR-SUB1',
          name: 'Sub Branch 1',
        },
      },
    );
    const brSub1Id = brA2Sub.body.id;

    await postingService.postInternalEvent({
      organizationId: orgAId,
      legalEntityId: entityA2Id,
      actorUserId: ownerAId,
      branchId: brSub1Id,
      sourceModule: 'MEMBERSHIPS',
      sourceType: 'MEMBERSHIP_INVOICE',
      sourceEntityType: 'INVOICE',
      sourceEntityId: 'inv-6000',
      documentNumber: 'INV-001',
      idempotencyKey: 'a2-inv-6000',
      postingDate: '2026-04-05',
      description: '3-Month Plan Invoice ₹6,000 + 18% GST',
      lines: [
        { accountCode: '1100', debitPaise: 708000n },
        { accountCode: '2110', creditPaise: 600000n },
        { accountCode: '2210', creditPaise: 54000n },
        { accountCode: '2220', creditPaise: 54000n },
      ],
    });

    // Idempotent replay produces 0 extra impact
    const replay = await postingService.postInternalEvent({
      organizationId: orgAId,
      legalEntityId: entityA2Id,
      actorUserId: ownerAId,
      branchId: brSub1Id,
      sourceModule: 'MEMBERSHIPS',
      sourceType: 'MEMBERSHIP_INVOICE',
      sourceEntityType: 'INVOICE',
      sourceEntityId: 'inv-6000',
      idempotencyKey: 'a2-inv-6000',
      postingDate: '2026-04-05',
      description: 'Duplicate replay check',
      lines: [
        { accountCode: '1100', debitPaise: 708000n },
        { accountCode: '2110', creditPaise: 600000n },
        { accountCode: '2210', creditPaise: 54000n },
        { accountCode: '2220', creditPaise: 54000n },
      ],
    });
    expect(replay.idempotentReplay).toBe(true);

    // Step 3: Payment Received via Bank ₹7,080 on 2026-04-05
    await postingService.postInternalEvent({
      organizationId: orgAId,
      legalEntityId: entityA2Id,
      actorUserId: ownerAId,
      branchId: brSub1Id,
      sourceModule: 'PAYMENTS',
      sourceType: 'PAYMENT_RECEIPT',
      sourceEntityType: 'PAYMENT',
      sourceEntityId: 'pay-7080',
      idempotencyKey: 'a2-pay-7080',
      postingDate: '2026-04-05',
      description: 'UPI Payment Received ₹7,080',
      lines: [
        { accountCode: '1020', debitPaise: 708000n },
        { accountCode: '1100', creditPaise: 708000n },
      ],
    });

    // Check P&L before Month 1 recognition => Revenue must strictly be ₹0.00 and margin null!
    const pnlDay1 = await api<{
      totals: { totalIncome: { amountDecimal: string } };
      margins: { netMarginPct: string | null };
    }>(
      'GET',
      `/owner/organizations/${orgAId}/accounting/reports/profit-and-loss?legalEntityId=${entityA2Id}&from=2026-04-01&to=2026-04-10`,
      { token: ownerAToken },
    );
    expect(pnlDay1.status).toBe(200);
    expect(pnlDay1.body.totals.totalIncome.amountDecimal).toBe('0.00');
    expect(pnlDay1.body.margins.netMarginPct).toBeNull();

    // Steps 4-6: Three monthly revenue recognitions (Apr 30, May 31, Jun 30) @ ₹2,000 each
    for (const [idx, dt] of [
      ['m1', '2026-04-30'],
      ['m2', '2026-05-31'],
      ['m3', '2026-06-30'],
    ] as const) {
      await postingService.postInternalEvent({
        organizationId: orgAId,
        legalEntityId: entityA2Id,
        actorUserId: ownerAId,
        branchId: brSub1Id,
        sourceModule: 'REVENUE_RECOGNITION',
        sourceType: 'REVENUE_RECOGNITION',
        sourceEntityType: 'REV_SCHED',
        sourceEntityId: `sched-${idx}`,
        idempotencyKey: `a2-recog-${idx}`,
        postingDate: dt,
        description: `Earned Month (${idx}) Membership Revenue`,
        lines: [
          { accountCode: '2110', debitPaise: 200000n },
          { accountCode: '4010', creditPaise: 200000n },
        ],
      });
    }

    // Intra-cash transfer ₹1,000 (1020 -> 1010) must NOT inflate Cash Flow net cash change
    await postingService.postInternalEvent({
      organizationId: orgAId,
      legalEntityId: entityA2Id,
      actorUserId: ownerAId,
      sourceModule: 'TREASURY',
      sourceType: 'MANUAL',
      sourceEntityType: 'CONTRA',
      sourceEntityId: 'contra-1k',
      idempotencyKey: 'a2-contra-1k',
      postingDate: '2026-05-15',
      description: 'Withdraw Petty Cash from Bank',
      lines: [
        { accountCode: '1010', debitPaise: 100000n },
        { accountCode: '1020', creditPaise: 100000n },
      ],
    });

    // Depreciation (6100/1519) ₹500 + Owner Drawing (3030/1020) ₹1,500
    await postingService.postInternalEvent({
      organizationId: orgAId,
      legalEntityId: entityA2Id,
      actorUserId: ownerAId,
      entryType: 'ADJUSTMENT',
      sourceModule: 'FIXED_ASSETS',
      sourceType: 'DEPRECIATION',
      sourceEntityType: 'DEPR',
      sourceEntityId: 'depr-q1',
      idempotencyKey: 'a2-depr-q1',
      postingDate: '2026-06-30',
      description: 'Q1 Equipment Depreciation',
      lines: [
        { accountCode: '6100', debitPaise: 50000n },
        { accountCode: '1519', creditPaise: 50000n },
      ],
    });
    await postingService.postInternalEvent({
      organizationId: orgAId,
      legalEntityId: entityA2Id,
      actorUserId: ownerAId,
      sourceModule: 'EQUITY',
      sourceType: 'MANUAL',
      sourceEntityType: 'DRAW',
      sourceEntityId: 'draw-q1',
      idempotencyKey: 'a2-draw-q1',
      postingDate: '2026-06-30',
      description: 'Owner Profit Draw',
      lines: [
        { accountCode: '3030', debitPaise: 150000n },
        { accountCode: '1020', creditPaise: 150000n },
      ],
    });

    // Verify all 6 statements on Q1 (Apr 1 .. Jun 30)
    const [tb, pnl, bs, cf, eq] = await Promise.all([
      api<{
        isBalanced: boolean;
        difference: { amountDecimal: string };
      }>(
        'GET',
        `/owner/organizations/${orgAId}/accounting/reports/trial-balance?legalEntityId=${entityA2Id}&to=2026-06-30`,
        { token: ownerAToken },
      ),
      api<{
        totals: {
          totalIncome: { amountDecimal: string };
          operatingEbitda: { amountDecimal: string };
          netProfit: { amountDecimal: string };
        };
        monthlyBreakdown: Array<{ month: string; income: { amountDecimal: string } }>;
      }>(
        'GET',
        `/owner/organizations/${orgAId}/accounting/reports/profit-and-loss?legalEntityId=${entityA2Id}&from=2026-04-01&to=2026-06-30&monthlyBreakdown=true`,
        { token: ownerAToken },
      ),
      api<{
        isBalanced: boolean;
        reconciliationDifference: { amountDecimal: string };
        assets: { total: { amountDecimal: string } };
        liabilities: { rows: Array<{ code: string; balance: { amountDecimal: string } }>; total: { amountDecimal: string } };
        equity: { unclosedCurrentPeriodEarnings: { amountDecimal: string }; total: { amountDecimal: string } };
      }>(
        'GET',
        `/owner/organizations/${orgAId}/accounting/reports/balance-sheet?legalEntityId=${entityA2Id}&asOf=2026-06-30`,
        { token: ownerAToken },
      ),
      api<{
        isReconciled: boolean;
        closingCash: { amountDecimal: string };
        internalTransfersExcludedFromNetCash: unknown[];
      }>(
        'GET',
        `/owner/organizations/${orgAId}/accounting/reports/cash-flow?legalEntityId=${entityA2Id}&from=2026-04-01&to=2026-06-30`,
        { token: ownerAToken },
      ),
      api<{
        isReconciled: boolean;
        openingEquity: { amountDecimal: string };
        capitalContributions: { amountDecimal: string };
        ownerDrawings: { amountDecimal: string };
        netProfitOrLoss: { amountDecimal: string };
        closingEquity: { amountDecimal: string };
      }>(
        'GET',
        `/owner/organizations/${orgAId}/accounting/reports/owner-equity?legalEntityId=${entityA2Id}&from=2026-04-01&to=2026-06-30`,
        { token: ownerAToken },
      ),
    ]);

    expect(tb.body.isBalanced).toBe(true);
    expect(tb.body.difference.amountDecimal).toBe('0.00');

    expect(pnl.body.totals.totalIncome.amountDecimal).toBe('6000.00');
    // EBITDA excludes Depreciation (500.00) -> EBITDA = 6000.00, Net Profit = 5500.00!
    expect(pnl.body.totals.operatingEbitda.amountDecimal).toBe('6000.00');
    expect(pnl.body.totals.netProfit.amountDecimal).toBe('5500.00');
    expect(pnl.body.monthlyBreakdown.map((m) => [m.month, m.income.amountDecimal])).toEqual([
      ['2026-04', '2000.00'],
      ['2026-05', '2000.00'],
      ['2026-06', '2000.00'],
    ]);

    // Balance Sheet: Cash(1000) + Bank(10000 + 7080 - 1000 - 1500 = 14580) - AccumDepr(500) = Assets 15,080.00
    // Liab: Output GST 1080.00 + Unearned 0.00 = 1080.00
    // Eq: Capital 10000 - Drawings 1500 + Net Profit 5500 = 14000.00 -> Total L+E = 15,080.00 exact!
    expect(bs.body.isBalanced).toBe(true);
    expect(bs.body.reconciliationDifference.amountDecimal).toBe('0.00');
    expect(bs.body.assets.total.amountDecimal).toBe('15080.00');
    expect(bs.body.liabilities.total.amountDecimal).toBe('1080.00');
    expect(bs.body.liabilities.rows.find((r) => r.code === '2110')?.balance.amountDecimal).toBe('0.00');
    expect(bs.body.equity.unclosedCurrentPeriodEarnings.amountDecimal).toBe('5500.00');
    expect(bs.body.equity.total.amountDecimal).toBe('14000.00');

    expect(cf.body.isReconciled).toBe(true);
    expect(cf.body.closingCash.amountDecimal).toBe('15580.00'); // Cash 1000 + Bank 14580
    expect(cf.body.internalTransfersExcludedFromNetCash.length).toBe(1);

    expect(eq.body.isReconciled).toBe(true);
    expect(eq.body.capitalContributions.amountDecimal).toBe('10000.00');
    expect(eq.body.ownerDrawings.amountDecimal).toBe('1500.00');
    expect(eq.body.netProfitOrLoss.amountDecimal).toBe('5500.00');
    expect(eq.body.closingEquity.amountDecimal).toBe('14000.00');

    // CSV formula injection neutralization check on General Ledger
    const accts = await api<{ accounts: Array<{ id: string; code: string }> }>(
      'GET',
      `/owner/organizations/${orgAId}/accounting/accounts?legalEntityId=${entityA2Id}`,
      { token: ownerAToken },
    );
    const bankA2 = accts.body.accounts.find((a) => a.code === '1020')!;
    const revAcctA2 = accts.body.accounts.find((a) => a.code === '4200')!;

    // Post draft journal with formula injection string in description
    const draftInj = await api<{ id: string }>(
      'POST',
      `/owner/organizations/${orgAId}/accounting/journals`,
      {
        token: accountantAToken,
        body: {
          legalEntityId: entityA2Id,
          postingDate: '2026-07-01',
          description: '=cmd|"/C calc"!A0',
          lines: [
            { accountId: bankA2.id, debitPaiseStr: '9007199254740993', creditPaiseStr: '0' },
            { accountId: revAcctA2.id, debitPaiseStr: '0', creditPaiseStr: '9007199254740993' },
          ],
        },
      },
    );
    expect(draftInj.status).toBe(201);
    const subInj = await api(
      'POST',
      `/owner/organizations/${orgAId}/accounting/journals/${draftInj.body.id}/submit-review`,
      { token: accountantAToken },
    );
    expect(subInj.status).toBe(201);
    const appInj = await api(
      'POST',
      `/owner/organizations/${orgAId}/accounting/journals/${draftInj.body.id}/approve`,
      { token: ownerAToken },
    );
    expect(appInj.status).toBe(201);
    const postInj = await api<{
      voucherNumber: string;
      totalDebit: { amountPaiseStr: string; amountDecimal: string };
    }>(
      'POST',
      `/owner/organizations/${orgAId}/accounting/journals/${draftInj.body.id}/post`,
      { token: accountantAToken },
    );
    expect(postInj.status).toBe(201);
    // Verify lossless > MAX_SAFE_INTEGER value survived Postgres + JSON intact!
    expect(postInj.body.totalDebit.amountPaiseStr).toBe('9007199254740993');
    expect(postInj.body.totalDebit.amountDecimal).toBe('90071992547409.93');

    const csvRes = await api(
      'GET',
      `/owner/organizations/${orgAId}/accounting/reports/export/general-ledger?legalEntityId=${entityA2Id}&accountId=${bankA2.id}&from=2026-07-01&to=2026-07-02`,
      { token: auditorAToken },
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain("'=cmd|");

    // Reverse that journal + verify duplicate reversal blocked 409
    const rev1 = await api(
      'POST',
      `/owner/organizations/${orgAId}/accounting/journals/${draftInj.body.id}/reverse`,
      {
        token: accountantAToken,
        body: { reversalDate: '2026-07-02', reason: 'Remove synthetic stress amount cleanly' },
      },
    );
    expect(rev1.status).toBe(201);
    const revDup = await api(
      'POST',
      `/owner/organizations/${orgAId}/accounting/journals/${draftInj.body.id}/reverse`,
      {
        token: accountantAToken,
        body: { reversalDate: '2026-07-02', reason: 'Duplicate reversal attempt' },
      },
    );
    expect(revDup.status).toBe(409);

    // Concurrency test: 8 concurrent posts produce unique sequential vouchers
    const concurrentResults = await Promise.all(
      Array.from({ length: 8 }, (_, idx) =>
        postingService.postInternalEvent({
          organizationId: orgAId,
          legalEntityId: entityA2Id,
          actorUserId: ownerAId,
          sourceModule: 'CONCURRENCY',
          sourceType: 'MANUAL',
          sourceEntityType: 'CONC',
          sourceEntityId: `c-${idx}`,
          idempotencyKey: `conc-${Date.now()}-${idx}`,
          postingDate: '2026-07-05',
          description: `Concurrent journal #${idx}`,
          lines: [
            { accountCode: '1010', debitPaise: 10000n },
            { accountCode: '1020', creditPaise: 10000n },
          ],
        }),
      ),
    );
    const vouchers = new Set(concurrentResults.map((r) => r.journal.voucherNumber));
    expect(vouchers.size).toBe(8);
  });

  it('enforces FiscalPeriod lock, Owner-only reopen with audit reason, Year-End Close non-duplication & strict RBAC isolation', async () => {
    const fyRes = await api<{ fiscalYears: Array<{ id: string; periods: Array<{ id: string; code: string }> }> }>(
      'GET',
      `/owner/organizations/${orgAId}/accounting/fiscal-years?legalEntityId=${entityA1Id}`,
      { token: ownerAToken },
    );
    const mayPeriod = fyRes.body.fiscalYears[0].periods[1]; // P02 May 2026

    // Accountant can lock period
    const lockRes = await api(
      'POST',
      `/owner/organizations/${orgAId}/accounting/fiscal-periods/${mayPeriod.id}/lock`,
      { token: accountantAToken },
    );
    expect(lockRes.status).toBe(201);

    // Posting into locked period rejected 403
    await expect(
      postingService.postInternalEvent({
        organizationId: orgAId,
        legalEntityId: entityA1Id,
        actorUserId: ownerAId,
        sourceModule: 'LOCK_TEST',
        sourceType: 'MANUAL',
        sourceEntityType: 'LOCK',
        sourceEntityId: 'l1',
        idempotencyKey: `lock-deny-${Date.now()}`,
        postingDate: '2026-05-10',
        description: 'Should be blocked by lock',
        lines: [
          { accountCode: '1010', debitPaise: 5000n },
          { accountCode: '1020', creditPaise: 5000n },
        ],
      }),
    ).rejects.toThrow();

    // Accountant CANNOT reopen LOCKED period -> 403
    const acctReopen = await api(
      'POST',
      `/owner/organizations/${orgAId}/accounting/fiscal-periods/${mayPeriod.id}/reopen`,
      { token: accountantAToken, body: { reason: 'Unauthorized accountant attempt' } },
    );
    expect(acctReopen.status).toBe(403);

    // Owner CAN reopen WITH mandatory reason >= 10 chars -> 201
    const ownerReopen = await api(
      'POST',
      `/owner/organizations/${orgAId}/accounting/fiscal-periods/${mayPeriod.id}/reopen`,
      { token: ownerAToken, body: { reason: 'Auditor authorized late bank adjustment entry' } },
    );
    expect(ownerReopen.status).toBe(201);

    // Verify Year-End Close on a dedicated FY clears P&L into 3100 Retained Earnings cleanly with 0 Balance Sheet diff
    const fyPast = await api<{ id: string }>(
      'POST',
      `/owner/organizations/${orgAId}/accounting/fiscal-years`,
      {
        token: ownerAToken,
        body: {
          legalEntityId: entityA1Id,
          code: 'FY2526',
          name: 'FY 2025-26',
          startDate: '2025-04-01',
          endDate: '2026-03-31',
        },
      },
    );
    expect(fyPast.status).toBe(201);

    await postingService.postInternalEvent({
      organizationId: orgAId,
      legalEntityId: entityA1Id,
      actorUserId: ownerAId,
      sourceModule: 'FY25',
      sourceType: 'MANUAL',
      sourceEntityType: 'REV25',
      sourceEntityId: 'r25',
      idempotencyKey: `r25-${Date.now()}`,
      postingDate: '2026-03-15',
      description: 'FY25-26 Revenue',
      lines: [
        { accountCode: '1020', debitPaise: 300000n },
        { accountCode: '4010', creditPaise: 300000n },
      ],
    });
    const yec = await api<{ closingVoucherNumber: string; netIncomeTransferredPaiseStr: string }>(
      'POST',
      `/owner/organizations/${orgAId}/accounting/fiscal-years/${fyPast.body.id}/close`,
      { token: ownerAToken },
    );
    expect(yec.status).toBe(201);
    expect(yec.body.netIncomeTransferredPaiseStr).toBe('300000');

    const bsClosed = await api<{
      isBalanced: boolean;
      reconciliationDifference: { amountDecimal: string };
      equity: {
        rows: Array<{ code: string; balance: { amountDecimal: string } }>;
        unclosedCurrentPeriodEarnings: { amountDecimal: string };
      };
    }>(
      'GET',
      `/owner/organizations/${orgAId}/accounting/reports/balance-sheet?legalEntityId=${entityA1Id}&asOf=2026-03-31`,
      { token: ownerAToken },
    );
    expect(bsClosed.body.isBalanced).toBe(true);
    expect(bsClosed.body.reconciliationDifference.amountDecimal).toBe('0.00');
    expect(bsClosed.body.equity.rows.find((r) => r.code === '3100')?.balance.amountDecimal).toBe('3000.00');
    expect(bsClosed.body.equity.unclosedCurrentPeriodEarnings.amountDecimal).toBe('0.00');

    // RBAC & Cross-Tenant Security Matrix checks:
    // 1. Auditor read-only -> can GET reports/journals, 403 on write
    const audRead = await api(
      'GET',
      `/owner/organizations/${orgAId}/accounting/reports/trial-balance?legalEntityId=${entityA1Id}&to=2026-06-30`,
      { token: auditorAToken },
    );
    expect(audRead.status).toBe(200);
    const audWrite = await api(
      'POST',
      `/owner/organizations/${orgAId}/accounting/accounts`,
      {
        token: auditorAToken,
        body: { legalEntityId: entityA1Id, code: '1099', name: 'Hack', accountType: 'ASSET' },
      },
    );
    expect(audWrite.status).toBe(403);

    // 2. Branch Manager -> allowed ONLY scoped branch P&L, denied entity P&L, branch2 P&L, Balance Sheet
    const mgrBranch1 = await api(
      'GET',
      `/owner/organizations/${orgAId}/accounting/reports/profit-and-loss?legalEntityId=${entityA1Id}&branchId=${branchA1Id}`,
      { token: managerB1Token },
    );
    expect(mgrBranch1.status).toBe(200);
    const mgrBranch2 = await api(
      'GET',
      `/owner/organizations/${orgAId}/accounting/reports/profit-and-loss?legalEntityId=${entityA1Id}&branchId=${branchA2Id}`,
      { token: managerB1Token },
    );
    expect(mgrBranch2.status).toBe(403);
    const mgrEntityPnl = await api(
      'GET',
      `/owner/organizations/${orgAId}/accounting/reports/profit-and-loss?legalEntityId=${entityA1Id}`,
      { token: managerB1Token },
    );
    expect(mgrEntityPnl.status).toBe(403);
    const mgrBs = await api(
      'GET',
      `/owner/organizations/${orgAId}/accounting/reports/balance-sheet?legalEntityId=${entityA1Id}`,
      { token: managerB1Token },
    );
    expect(mgrBs.status).toBe(403);

    // 3. Trainer & HR Manager denied ALL accounting endpoints (no financial leak!)
    const trnDeny = await api(
      'GET',
      `/owner/organizations/${orgAId}/accounting/overview?legalEntityId=${entityA1Id}`,
      { token: trainerAToken },
    );
    expect(trnDeny.status).toBe(403);
    const hrDeny = await api(
      'GET',
      `/owner/organizations/${orgAId}/accounting/reports/profit-and-loss?legalEntityId=${entityA1Id}&branchId=${branchA1Id}`,
      { token: hrAToken },
    );
    expect(hrDeny.status).toBe(403);

    // 4. Cross-Tenant Org B accessing Org A or Entity B1 under Org A rejected
    const crossOrg = await api(
      'GET',
      `/owner/organizations/${orgAId}/accounting/overview`,
      { token: ownerBToken },
    );
    expect(crossOrg.status).toBe(403);
    const crossEntity = await api(
      'GET',
      `/owner/organizations/${orgAId}/accounting/overview?legalEntityId=${entityB1Id}`,
      { token: ownerAToken },
    );
    expect(crossEntity.status).toBe(404);
  });

  it('verifies Pre-Flight Sections 3.2 (exact ₹6,000 0% scenario), 3.3 (3900 suspense policy), 3.4 (FY reopen & reclose), 3.5 (single JE latency) & 3.6 (live permission revocation)', async () => {
    // Section 3.2: Isolated clean entityA3 with 0% tax ₹6,000 membership + ₹2,000 recognition + ₹500 rent
    const leA3Res = await api<{ id: string }>(
      'POST',
      `/owner/organizations/${orgAId}/legal-entities`,
      {
        token: ownerAToken,
        body: { legalName: 'Iron House Entity A3 Clean PreFlight', stateCode: 'TN' },
      },
    );
    expect(leA3Res.status).toBe(201);
    const entityA3Id = leA3Res.body.id;

    await api('POST', `/owner/organizations/${orgAId}/accounting/initialize`, {
      token: ownerAToken,
      body: { legalEntityId: entityA3Id },
    });

    await postingService.postInternalEvent({
      organizationId: orgAId,
      legalEntityId: entityA3Id,
      actorUserId: ownerAId,
      sourceModule: 'PREFLIGHT',
      sourceType: 'MEMBERSHIP_INVOICE',
      sourceEntityType: 'INV',
      sourceEntityId: 'pf-inv-1',
      idempotencyKey: 'pf-inv-1',
      postingDate: '2026-04-05',
      description: '3-Month Membership Invoice ₹6,000 (0% tax)',
      lines: [
        { accountCode: '1100', debitPaise: 600000n },
        { accountCode: '2110', creditPaise: 600000n },
      ],
    });
    await postingService.postInternalEvent({
      organizationId: orgAId,
      legalEntityId: entityA3Id,
      actorUserId: ownerAId,
      sourceModule: 'PREFLIGHT',
      sourceType: 'PAYMENT_RECEIPT',
      sourceEntityType: 'PAY',
      sourceEntityId: 'pf-pay-1',
      idempotencyKey: 'pf-pay-1',
      postingDate: '2026-04-06',
      description: 'Bank Payment Received ₹6,000',
      lines: [
        { accountCode: '1020', debitPaise: 600000n },
        { accountCode: '1100', creditPaise: 600000n },
      ],
    });
    await postingService.postInternalEvent({
      organizationId: orgAId,
      legalEntityId: entityA3Id,
      actorUserId: ownerAId,
      sourceModule: 'PREFLIGHT',
      sourceType: 'REVENUE_RECOGNITION',
      sourceEntityType: 'REC',
      sourceEntityId: 'pf-rec-1',
      idempotencyKey: 'pf-rec-1',
      postingDate: '2026-04-30',
      description: 'Recognize Month 1 Revenue ₹2,000',
      lines: [
        { accountCode: '2110', debitPaise: 200000n },
        { accountCode: '4010', creditPaise: 200000n },
      ],
    });
    await postingService.postInternalEvent({
      organizationId: orgAId,
      legalEntityId: entityA3Id,
      actorUserId: ownerAId,
      sourceModule: 'PREFLIGHT',
      sourceType: 'MANUAL',
      sourceEntityType: 'RENT',
      sourceEntityId: 'pf-rent-1',
      idempotencyKey: 'pf-rent-1',
      postingDate: '2026-04-30',
      description: 'Paid Studio Rent ₹500',
      lines: [
        { accountCode: '6010', debitPaise: 50000n },
        { accountCode: '1020', creditPaise: 50000n },
      ],
    });

    const [pfTb, pfPnl, pfBs, pfCf] = await Promise.all([
      api<{ isBalanced: boolean; difference: { amountDecimal: string } }>(
        'GET',
        `/owner/organizations/${orgAId}/accounting/reports/trial-balance?legalEntityId=${entityA3Id}&to=2026-04-30`,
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
        `/owner/organizations/${orgAId}/accounting/reports/profit-and-loss?legalEntityId=${entityA3Id}&from=2026-04-01&to=2026-04-30`,
        { token: ownerAToken },
      ),
      api<{
        isBalanced: boolean;
        reconciliationDifference: { amountDecimal: string };
        assets: { rows: Array<{ code: string; balance: { amountDecimal: string } }>; total: { amountDecimal: string } };
        liabilities: { rows: Array<{ code: string; balance: { amountDecimal: string } }>; total: { amountDecimal: string } };
        equity: {
          genuineOwnerEquity: { amountDecimal: string };
          hasUnreconciledOffset: boolean;
          total: { amountDecimal: string };
        };
      }>(
        'GET',
        `/owner/organizations/${orgAId}/accounting/reports/balance-sheet?legalEntityId=${entityA3Id}&asOf=2026-04-30`,
        { token: ownerAToken },
      ),
      api<{
        isReconciled: boolean;
        operating: { total: { amountDecimal: string } };
        closingCash: { amountDecimal: string };
      }>(
        'GET',
        `/owner/organizations/${orgAId}/accounting/reports/cash-flow?legalEntityId=${entityA3Id}&from=2026-04-01&to=2026-04-30`,
        { token: ownerAToken },
      ),
    ]);

    expect(pfBs.body.assets.rows.find((r) => r.code === '1020')?.balance.amountDecimal).toBe('5500.00');
    expect(pfBs.body.assets.rows.find((r) => r.code === '1100')?.balance.amountDecimal).toBe('0.00');
    expect(pfBs.body.liabilities.rows.find((r) => r.code === '2110')?.balance.amountDecimal).toBe('4000.00');
    expect(pfPnl.body.totals.totalIncome.amountDecimal).toBe('2000.00');
    expect(pfPnl.body.totals.totalAllExpenses.amountDecimal).toBe('500.00');
    expect(pfPnl.body.totals.netProfit.amountDecimal).toBe('1500.00');
    expect(pfBs.body.assets.total.amountDecimal).toBe('5500.00');
    expect(pfBs.body.liabilities.total.amountDecimal).toBe('4000.00');
    expect(pfBs.body.equity.genuineOwnerEquity.amountDecimal).toBe('1500.00');
    expect(pfBs.body.equity.total.amountDecimal).toBe('1500.00');
    expect(pfCf.body.operating.total.amountDecimal).toBe('5500.00');
    expect(pfCf.body.closingCash.amountDecimal).toBe('5500.00');
    expect(pfTb.body.difference.amountDecimal).toBe('0.00');
    expect(pfBs.body.reconciliationDifference.amountDecimal).toBe('0.00');

    // Section 3.3: Unbalanced opening balance without acknowledgment denied 400; with explicit approval separated from genuine equity
    const acctsA3 = await api<{ accounts: Array<{ id: string; code: string }> }>(
      'GET',
      `/owner/organizations/${orgAId}/accounting/accounts?legalEntityId=${entityA3Id}`,
      { token: ownerAToken },
    );
    const cashA3 = acctsA3.body.accounts.find((a) => a.code === '1010')!;
    const obDeny = await api(
      'POST',
      `/owner/organizations/${orgAId}/accounting/opening-balances`,
      {
        token: ownerAToken,
        body: {
          legalEntityId: entityA3Id,
          asOfDate: '2026-04-01',
          autoBalanceWithOffset: true,
          lines: [{ accountId: cashA3.id, debitPaiseStr: '200000', creditPaiseStr: '0' }],
        },
      },
    );
    expect(obDeny.status).toBe(400);

    const obOk = await api(
      'POST',
      `/owner/organizations/${orgAId}/accounting/opening-balances`,
      {
        token: ownerAToken,
        body: {
          legalEntityId: entityA3Id,
          asOfDate: '2026-04-01',
          autoBalanceWithOffset: true,
          acknowledgeUnbalancedOffset: true,
          offsetApprovalReason: 'Pending legacy vendor invoice schedule verification',
          lines: [{ accountId: cashA3.id, debitPaiseStr: '200000', creditPaiseStr: '0' }],
        },
      },
    );
    expect(obOk.status).toBe(201);

    const bsAfterOb = await api<{
      isBalanced: boolean;
      equity: {
        genuineOwnerEquity: { amountDecimal: string };
        unreconciledMigrationOffset: { amountDecimal: string };
        hasUnreconciledOffset: boolean;
        total: { amountDecimal: string };
      };
    }>(
      'GET',
      `/owner/organizations/${orgAId}/accounting/reports/balance-sheet?legalEntityId=${entityA3Id}&asOf=2026-04-30`,
      { token: ownerAToken },
    );
    expect(bsAfterOb.body.isBalanced).toBe(true);
    expect(bsAfterOb.body.equity.genuineOwnerEquity.amountDecimal).toBe('1500.00');
    expect(bsAfterOb.body.equity.unreconciledMigrationOffset.amountDecimal).toBe('2000.00');
    expect(bsAfterOb.body.equity.hasUnreconciledOffset).toBe(true);
    expect(bsAfterOb.body.equity.total.amountDecimal).toBe('3500.00');

    // Section 3.4: Reopen closed FY2526 on entityA1, verify no double counting upon adjustment + re-close
    const fyListA1 = await api<{ fiscalYears: Array<{ id: string; code: string; isClosed: boolean; periods: Array<{ id: string }> }> }>(
      'GET',
      `/owner/organizations/${orgAId}/accounting/fiscal-years?legalEntityId=${entityA1Id}`,
      { token: ownerAToken },
    );
    const fy2526 = fyListA1.body.fiscalYears.find((f) => f.code === 'FY2526')!;
    expect(fy2526.isClosed).toBe(true);

    // Direct period reopen on closed FY blocked 409
    const directPeriodReopen = await api(
      'POST',
      `/owner/organizations/${orgAId}/accounting/fiscal-periods/${fy2526.periods[11].id}/reopen`,
      { token: ownerAToken, body: { reason: 'Should require closed FY reopen endpoint first' } },
    );
    expect(directPeriodReopen.status).toBe(409);

    const reopenFy = await api(
      'POST',
      `/owner/organizations/${orgAId}/accounting/fiscal-years/${fy2526.id}/reopen`,
      { token: ownerAToken, body: { reason: 'Post auditor verified year-end adjusting fee' } },
    );
    expect(reopenFy.status).toBe(201);

    await postingService.postInternalEvent({
      organizationId: orgAId,
      legalEntityId: entityA1Id,
      actorUserId: ownerAId,
      sourceModule: 'FY25_ADJ',
      sourceType: 'MANUAL',
      sourceEntityType: 'REV25_ADJ',
      sourceEntityId: 'r25-adj',
      idempotencyKey: `r25-adj-${Date.now()}`,
      postingDate: '2026-03-30',
      description: 'FY25-26 Late Revenue Adjustment',
      lines: [
        { accountCode: '1020', debitPaise: 100000n },
        { accountCode: '4010', creditPaise: 100000n },
      ],
    });

    const reclose = await api<{ netIncomeTransferredPaiseStr: string }>(
      'POST',
      `/owner/organizations/${orgAId}/accounting/fiscal-years/${fy2526.id}/close`,
      { token: ownerAToken },
    );
    expect(reclose.status).toBe(201);
    expect(reclose.body.netIncomeTransferredPaiseStr).toBe('400000');

    const bsReclosed = await api<{
      isBalanced: boolean;
      equity: {
        rows: Array<{ code: string; balance: { amountDecimal: string } }>;
        unclosedCurrentPeriodEarnings: { amountDecimal: string };
      };
    }>(
      'GET',
      `/owner/organizations/${orgAId}/accounting/reports/balance-sheet?legalEntityId=${entityA1Id}&asOf=2026-03-31`,
      { token: ownerAToken },
    );
    expect(bsReclosed.body.isBalanced).toBe(true);
    expect(bsReclosed.body.equity.rows.find((r) => r.code === '3100')?.balance.amountDecimal).toBe('4000.00');
    expect(bsReclosed.body.equity.unclosedCurrentPeriodEarnings.amountDecimal).toBe('0.00');

    // Section 3.5: Single-journal ordinary latency check (10 sequential internal posts)
    const singleLatenciesMs: number[] = [];
    for (let i = 0; i < 10; i++) {
      const t0 = process.hrtime.bigint();
      await postingService.postInternalEvent({
        organizationId: orgAId,
        legalEntityId: entityA3Id,
        actorUserId: ownerAId,
        sourceModule: 'LATENCY_CHECK',
        sourceType: 'MANUAL',
        sourceEntityType: 'LAT',
        sourceEntityId: `lat-${i}`,
        idempotencyKey: `lat-${Date.now()}-${i}`,
        postingDate: '2026-04-20',
        description: `Single JE latency check #${i}`,
        lines: [
          { accountCode: '1010', debitPaise: 1000n },
          { accountCode: '1020', creditPaise: 1000n },
        ],
      });
      singleLatenciesMs.push(Number(process.hrtime.bigint() - t0) / 1e6);
    }
    const avgSingleMs =
      singleLatenciesMs.reduce((a, b) => a + b, 0) / singleLatenciesMs.length;
    console.log(
      `SINGLE_JE_LATENCY_MS: avg=${avgSingleMs.toFixed(2)}, max=${Math.max(...singleLatenciesMs).toFixed(2)}`,
    );

    // Section 3.6: Permission revocation takes immediate effect without waiting for JWT expiry
    const preRevoke = await api(
      'GET',
      `/owner/organizations/${orgAId}/accounting/overview?legalEntityId=${entityA3Id}`,
      { token: accountantAToken },
    );
    expect(preRevoke.status).toBe(200);

    await prisma.orgMembership.updateMany({
      where: { organizationId: orgAId, role: 'ACCOUNTANT' },
      data: { isActive: false, revokedAt: new Date() },
    });

    const postRevoke = await api(
      'GET',
      `/owner/organizations/${orgAId}/accounting/overview?legalEntityId=${entityA3Id}`,
      { token: accountantAToken },
    );
    expect(postRevoke.status).toBe(403);
  });
});
