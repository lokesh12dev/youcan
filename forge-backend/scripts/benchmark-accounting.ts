import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const dbUrl = process.env.DATABASE_URL || '';
if (!dbUrl.includes('forge_test')) {
  console.error(
    `REFUSING to run accounting benchmark outside forge_test (got DATABASE_URL="${dbUrl}")`,
  );
  process.exit(1);
}

const prisma = new PrismaClient();

async function measure<T>(label: string, fn: () => Promise<T>) {
  const start = process.hrtime.bigint();
  const res = await fn();
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  return { label, ms: Number(ms.toFixed(2)), res };
}

async function seedSyntheticBatch(params: {
  runPrefix: string;
  orgId: string;
  legalEntityId: string;
  fiscalYearId: string;
  fiscalPeriodIds: string[];
  userId: string;
  accountIds: { bank: string; ar: string; unearned: string; rev: string; rent: string };
  startIndex: number;
  entriesToInsert: number;
}) {
  const chunkSize = 1000;
  for (let offset = 0; offset < params.entriesToInsert; offset += chunkSize) {
    const count = Math.min(chunkSize, params.entriesToInsert - offset);
    const baseIdx = params.startIndex + offset;
    await prisma.$transaction(async (tx) => {
      // Statement 1: batch insert entries as DRAFT and both JournalLine legs
      await tx.$executeRawUnsafe(`
        WITH nums AS (
          SELECT g AS n
          FROM generate_series(${baseIdx + 1}, ${baseIdx + count}) AS g
        ),
        ins_entries AS (
          INSERT INTO "JournalEntry" (
            id, "organizationId", "legalEntityId", "fiscalYearId", "fiscalPeriodId",
            "entryType", status, "draftNumber", "voucherNumber", "postingDate",
            description, "sourceType", "totalDebitPaise", "totalCreditPaise",
            currency, "createdByUserId", "postedByUserId", "postedAt", "updatedAt"
          )
          SELECT
            'bench-${params.runPrefix}-je-' || n,
            '${params.orgId}',
            '${params.legalEntityId}',
            '${params.fiscalYearId}',
            '${params.fiscalPeriodIds[0]}',
            'SYSTEM_POSTING'::"JournalEntryType",
            'DRAFT'::"JournalStatus",
            'D-BENCH-${params.runPrefix}-' || n,
            'SYS-BENCH-' || LPAD(n::text, 7, '0'),
            DATE '2026-04-01' + ((n % 300)::int),
            'Synthetic Benchmark Entry #' || n,
            'REVENUE_RECOGNITION'::"JournalSourceType",
            200000,
            200000,
            'INR',
            '${params.userId}',
            '${params.userId}',
            NOW(),
            NOW()
          FROM nums
          RETURNING id, split_part(id, '-', 4)::int AS seq_no
        ),
        ins_lines_dr AS (
          INSERT INTO "JournalLine" (
            id, "journalEntryId", "lineOrder", "accountId", description, "debitPaise", "creditPaise"
          )
          SELECT
            'bench-${params.runPrefix}-jl1-' || seq_no,
            id,
            1,
            CASE WHEN seq_no % 3 = 0 THEN '${params.accountIds.rent}' ELSE '${params.accountIds.bank}' END,
            'Debit leg ' || seq_no,
            200000,
            0
          FROM ins_entries
        )
        INSERT INTO "JournalLine" (
          id, "journalEntryId", "lineOrder", "accountId", description, "debitPaise", "creditPaise"
        )
        SELECT
          'bench-${params.runPrefix}-jl2-' || seq_no,
          id,
          2,
          CASE WHEN seq_no % 3 = 0 THEN '${params.accountIds.bank}' ELSE '${params.accountIds.rev}' END,
          'Credit leg ' || seq_no,
          0,
          200000
        FROM ins_entries;
      `);

      // Statement 2: same-transaction snapshot now sees the DRAFT rows & JournalLines; promote to POSTED
      await tx.$executeRawUnsafe(`
        UPDATE "JournalEntry"
        SET status = 'POSTED'::"JournalStatus"
        WHERE "legalEntityId" = '${params.legalEntityId}'
          AND status = 'DRAFT'::"JournalStatus";
      `);
    }, { timeout: 60000 });
  }
}

async function runSuiteMeasurements(legalEntityId: string, bankAcctId: string) {
  const tb = await measure('TrialBalance', () =>
    prisma.$queryRaw`
      SELECT a.code,
             COALESCE(SUM(jl."debitPaise"), 0)::bigint AS dr,
             COALESCE(SUM(jl."creditPaise"), 0)::bigint AS cr
      FROM "Account" a
      LEFT JOIN "JournalLine" jl ON jl."accountId" = a.id
      LEFT JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
        AND je."legalEntityId" = ${legalEntityId}
        AND je.status = 'POSTED'
        AND je."postingDate" <= DATE '2027-03-31'
      WHERE a."legalEntityId" = ${legalEntityId}
      GROUP BY a.id, a.code
      ORDER BY a.code ASC
    `,
  );

  const pnl = await measure('ProfitAndLoss', () =>
    prisma.$queryRaw`
      SELECT a.code, a."accountType"::text,
             COALESCE(SUM(jl."debitPaise"), 0)::bigint AS dr,
             COALESCE(SUM(jl."creditPaise"), 0)::bigint AS cr
      FROM "JournalLine" jl
      JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
      JOIN "Account" a ON a.id = jl."accountId"
      WHERE je."legalEntityId" = ${legalEntityId}
        AND je.status = 'POSTED'
        AND je."postingDate" >= DATE '2026-04-01'
        AND je."postingDate" <= DATE '2027-03-31'
        AND a."accountType" IN ('INCOME', 'COGS', 'EXPENSE')
      GROUP BY a.id, a.code, a."accountType"
    `,
  );

  const glPage = await measure('GeneralLedgerPage50', () =>
    prisma.$queryRaw`
      SELECT jl.id, je."voucherNumber", je."postingDate", jl."debitPaise", jl."creditPaise"
      FROM "JournalLine" jl
      JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
      WHERE jl."accountId" = ${bankAcctId}
        AND je."legalEntityId" = ${legalEntityId}
        AND je.status = 'POSTED'
      ORDER BY je."postingDate" ASC, je."postedAt" ASC NULLS LAST, je."voucherNumber" ASC, jl."lineOrder" ASC
      LIMIT 50 OFFSET 0
    `,
  );

  const cashFlowAgg = await measure('CashFlowPoolCheck', () =>
    prisma.$queryRaw`
      SELECT COALESCE(SUM(jl."debitPaise" - jl."creditPaise"), 0)::bigint AS net_cash
      FROM "JournalLine" jl
      JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
      JOIN "Account" a ON a.id = jl."accountId"
      WHERE je."legalEntityId" = ${legalEntityId}
        AND je.status = 'POSTED'
        AND (a."isCashAccount" = true OR a."isBankAccount" = true)
    `,
  );

  return { tbMs: tb.ms, pnlMs: pnl.ms, glPageMs: glPage.ms, cfMs: cashFlowAgg.ms };
}

async function main() {
  const tag = Date.now().toString(36);
  const pwHash = await bcrypt.hash('BenchStrong#123', 10);
  const user = await prisma.user.create({
    data: {
      email: `bench.${tag}@forge-p2.test`,
      name: 'Benchmark Runner',
      role: 'OWNER',
      passwordHash: pwHash,
    },
  });

  const org = await prisma.organization.create({
    data: {
      name: `Benchmark Gym ${tag}`,
      slug: `bench-gym-${tag}`,
      ownerUserId: user.id,
      fiscalYearStartMonth: 4,
    },
  });

  const entity = await prisma.legalEntity.create({
    data: { organizationId: org.id, legalName: `Bench Entity ${tag}` },
  });

  const grpAsset = await prisma.accountGroup.create({
    data: {
      organizationId: org.id,
      legalEntityId: entity.id,
      code: '1000',
      name: 'Assets',
      accountType: 'ASSET',
      normalBalance: 'DEBIT',
    },
  });
  const grpLiab = await prisma.accountGroup.create({
    data: {
      organizationId: org.id,
      legalEntityId: entity.id,
      code: '2000',
      name: 'Liabilities',
      accountType: 'LIABILITY',
      normalBalance: 'CREDIT',
    },
  });
  const grpInc = await prisma.accountGroup.create({
    data: {
      organizationId: org.id,
      legalEntityId: entity.id,
      code: '4000',
      name: 'Income',
      accountType: 'INCOME',
      normalBalance: 'CREDIT',
    },
  });
  const grpExp = await prisma.accountGroup.create({
    data: {
      organizationId: org.id,
      legalEntityId: entity.id,
      code: '6000',
      name: 'Expenses',
      accountType: 'EXPENSE',
      normalBalance: 'DEBIT',
    },
  });

  const [acctBank, acctAr, acctUnearned, acctRev, acctRent] = await Promise.all([
    prisma.account.create({
      data: {
        organizationId: org.id,
        legalEntityId: entity.id,
        groupId: grpAsset.id,
        code: '1020',
        name: 'Operating Bank',
        accountType: 'ASSET',
        normalBalance: 'DEBIT',
        isBankAccount: true,
      },
    }),
    prisma.account.create({
      data: {
        organizationId: org.id,
        legalEntityId: entity.id,
        groupId: grpAsset.id,
        code: '1100',
        name: 'Accounts Receivable',
        accountType: 'ASSET',
        normalBalance: 'DEBIT',
      },
    }),
    prisma.account.create({
      data: {
        organizationId: org.id,
        legalEntityId: entity.id,
        groupId: grpLiab.id,
        code: '2110',
        name: 'Unearned Revenue',
        accountType: 'LIABILITY',
        normalBalance: 'CREDIT',
      },
    }),
    prisma.account.create({
      data: {
        organizationId: org.id,
        legalEntityId: entity.id,
        groupId: grpInc.id,
        code: '4010',
        name: 'Membership Revenue',
        accountType: 'INCOME',
        normalBalance: 'CREDIT',
      },
    }),
    prisma.account.create({
      data: {
        organizationId: org.id,
        legalEntityId: entity.id,
        groupId: grpExp.id,
        code: '6010',
        name: 'Rent',
        accountType: 'EXPENSE',
        normalBalance: 'DEBIT',
      },
    }),
  ]);

  const fy = await prisma.fiscalYear.create({
    data: {
      organizationId: org.id,
      legalEntityId: entity.id,
      code: 'FY2627',
      name: 'FY 2026-27',
      startDate: new Date('2026-04-01T00:00:00.000Z'),
      endDate: new Date('2027-03-31T00:00:00.000Z'),
    },
  });
  const period = await prisma.fiscalPeriod.create({
    data: {
      organizationId: org.id,
      legalEntityId: entity.id,
      fiscalYearId: fy.id,
      periodNumber: 1,
      code: 'FY2627-ALL',
      name: 'Full Year Benchmark Period',
      startDate: new Date('2026-04-01T00:00:00.000Z'),
      endDate: new Date('2027-03-31T00:00:00.000Z'),
      status: 'OPEN',
    },
  });

  const acctIds = {
    bank: acctBank.id,
    ar: acctAr.id,
    unearned: acctUnearned.id,
    rev: acctRev.id,
    rent: acctRent.id,
  };

  console.log('=== FORGE ACCOUNTING BENCHMARK ON forge_test ===');
  let insertedEntries = 0;
  for (const targetLines of [1000, 10000, 100000]) {
    const targetEntries = targetLines / 2;
    const needed = targetEntries - insertedEntries;
    const seedRes = await measure(`Seed_${targetLines}_lines`, () =>
      seedSyntheticBatch({
        runPrefix: tag,
        orgId: org.id,
        legalEntityId: entity.id,
        fiscalYearId: fy.id,
        fiscalPeriodIds: [period.id],
        userId: user.id,
        accountIds: acctIds,
        startIndex: insertedEntries,
        entriesToInsert: needed,
      }),
    );
    insertedEntries = targetEntries;
    const countCheck = await prisma.$queryRaw<Array<{ posted_lines: bigint }>>`
      SELECT COUNT(*)::bigint AS posted_lines
      FROM "JournalLine" jl
      JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
      WHERE je."legalEntityId" = ${entity.id}
        AND je.status = 'POSTED'
    `;
    const verifiedPostedLines = Number(countCheck[0]?.posted_lines ?? 0n);
    if (verifiedPostedLines !== targetLines) {
      throw new Error(
        `Benchmark integrity check failed: expected ${targetLines} POSTED lines, found ${verifiedPostedLines}`,
      );
    }
    await prisma.$executeRawUnsafe('ANALYZE "JournalEntry";');
    await prisma.$executeRawUnsafe('ANALYZE "JournalLine";');

    // Warm up query cache once, then measure
    await runSuiteMeasurements(entity.id, acctBank.id);
    const stats = await runSuiteMeasurements(entity.id, acctBank.id);
    console.log(
      JSON.stringify({
        linesCount: targetLines,
        entriesCount: targetEntries,
        verifiedPostedLines,
        batchInsertMs: seedRes.ms,
        trialBalanceMs: stats.tbMs,
        profitAndLossMs: stats.pnlMs,
        generalLedgerPageMs: stats.glPageMs,
        cashFlowPoolMs: stats.cfMs,
      }),
    );
  }

  // Print EXPLAIN ANALYZE on Trial Balance & General Ledger @ 100k lines
  const explainTb = await prisma.$queryRawUnsafe<Array<{ 'QUERY PLAN': string }>>(`
    EXPLAIN ANALYZE
    SELECT a.code,
           COALESCE(SUM(jl."debitPaise"), 0)::bigint AS dr,
           COALESCE(SUM(jl."creditPaise"), 0)::bigint AS cr
    FROM "Account" a
    LEFT JOIN "JournalLine" jl ON jl."accountId" = a.id
    LEFT JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
      AND je."legalEntityId" = '${entity.id}'
      AND je.status = 'POSTED'
      AND je."postingDate" <= DATE '2027-03-31'
    WHERE a."legalEntityId" = '${entity.id}'
    GROUP BY a.id, a.code
    ORDER BY a.code ASC;
  `);
  console.log('--- EXPLAIN ANALYZE TRIAL BALANCE @ 100K LINES ---');
  for (const row of explainTb) {
    console.log(row['QUERY PLAN']);
  }

  const explainGl = await prisma.$queryRawUnsafe<Array<{ 'QUERY PLAN': string }>>(`
    EXPLAIN ANALYZE
    SELECT jl.id, je."voucherNumber", je."postingDate", jl."debitPaise", jl."creditPaise"
    FROM "JournalLine" jl
    JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
    WHERE jl."accountId" = '${acctBank.id}'
      AND je."legalEntityId" = '${entity.id}'
      AND je.status = 'POSTED'
    ORDER BY je."postingDate" ASC, je."postedAt" ASC NULLS LAST, je."voucherNumber" ASC, jl."lineOrder" ASC
    LIMIT 50 OFFSET 0;
  `);
  console.log('--- EXPLAIN ANALYZE GENERAL LEDGER @ 100K LINES ---');
  for (const row of explainGl) {
    console.log(row['QUERY PLAN']);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
