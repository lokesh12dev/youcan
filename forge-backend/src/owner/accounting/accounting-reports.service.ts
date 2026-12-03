import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { AccountType, CashFlowCategory } from '@prisma/client';
import { MoneyHelper } from '../../common/money/money.helper';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import { AccountingSetupService } from './accounting-setup.service';
import { ReportExportKind } from './accounting.dto';
import {
  formatDateIso,
  parseIsoDateStrict,
  sanitizeCsvCell,
  toMoney,
} from './accounting.types';

interface AccountAggRow {
  accountId: string;
  code: string;
  name: string;
  accountType: AccountType;
  subType: string | null;
  normalBalance: 'DEBIT' | 'CREDIT';
  cashFlowCategory: CashFlowCategory;
  isCashAccount: boolean;
  isBankAccount: boolean;
  isContra: boolean;
  openDebit: bigint;
  openCredit: bigint;
  periodDebit: bigint;
  periodCredit: bigint;
}

@Injectable()
export class AccountingReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly setupService: AccountingSetupService,
  ) {}

  assertFullAccountingAccess(ctx: OwnerResolvedContext) {
    if (!ctx.permissions.includes('ACCOUNTING_READ')) {
      throw new ForbiddenException(
        'Full accounting ledgers and financial statements require ACCOUNTING_READ permission.',
      );
    }
  }

  assertProfitLossAccess(ctx: OwnerResolvedContext, requestedBranchId?: string) {
    if (ctx.permissions.includes('ACCOUNTING_READ')) {
      return;
    }
    if (!ctx.permissions.includes('REPORTS_READ')) {
      throw new ForbiddenException('Missing REPORTS_READ permission.');
    }
    // BRANCH_MANAGER holds REPORTS_READ without ACCOUNTING_READ: restricted strictly to scoped branch P&L
    if (!ctx.roles.includes('BRANCH_MANAGER')) {
      throw new ForbiddenException(
        'Accounting P&L access requires ACCOUNTING_READ or scoped BRANCH_MANAGER role.',
      );
    }
    if (!requestedBranchId) {
      throw new ForbiddenException(
        'Branch Managers must pass an authorized branchId for scoped Profit & Loss.',
      );
    }
    if (!ctx.hasAllBranchAccess && !ctx.allowedBranchIds.includes(requestedBranchId)) {
      throw new ForbiddenException('Access denied for the requested branchId.');
    }
  }

  async getOverviewSummary(
    organizationId: string,
    legalEntityId?: string,
    branchId?: string,
    fromStr?: string,
    toStr?: string,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      legalEntityId,
    );
    const today = new Date();
    const defaultFrom = `${today.getUTCFullYear()}-${String(today.getUTCMonth() + 1).padStart(2, '0')}-01`;
    const defaultTo = formatDateIso(today);
    const from = fromStr ?? defaultFrom;
    const to = toStr ?? defaultTo;

    const [
      bs,
      pnl,
      tb,
      settings,
      pendingCount,
      postedCount,
      accountsCount,
      periods,
      recentJournals,
    ] = await Promise.all([
      this.getBalanceSheet(organization.id, legalEntity.id, to),
      this.getProfitAndLoss(organization.id, legalEntity.id, from, to, branchId),
      this.getTrialBalance(organization.id, legalEntity.id, from, to, false),
      this.prisma.accountingSettings.findUnique({
        where: { legalEntityId: legalEntity.id },
      }),
      this.prisma.journalEntry.count({
        where: {
          legalEntityId: legalEntity.id,
          status: { in: ['DRAFT', 'REVIEW', 'APPROVED'] },
        },
      }),
      this.prisma.journalEntry.count({
        where: { legalEntityId: legalEntity.id, status: 'POSTED' },
      }),
      this.prisma.account.count({
        where: { legalEntityId: legalEntity.id, isActive: true },
      }),
      this.prisma.fiscalPeriod.findMany({
        where: { legalEntityId: legalEntity.id },
        orderBy: { startDate: 'asc' },
      }),
      this.prisma.journalEntry.findMany({
        where: { legalEntityId: legalEntity.id, status: 'POSTED' },
        orderBy: [{ postingDate: 'desc' }, { postedAt: 'desc' }],
        take: 6,
        select: {
          id: true,
          voucherNumber: true,
          postingDate: true,
          description: true,
          entryType: true,
          totalDebitPaise: true,
          currency: true,
          isDemoData: true,
        },
      }),
    ]);

    const findAcctBalance = (code: string): bigint => {
      const all: Array<{ code: string; balance: { amountPaiseStr: string } }> = [
        ...bs.assets.rows,
        ...bs.liabilities.rows,
        ...bs.equity.rows,
      ];
      const hit = all.find((r) => r.code === code);
      return hit ? BigInt(hit.balance.amountPaiseStr) : 0n;
    };

    const cashAndBankPaise =
      findAcctBalance('1010') + findAcctBalance('1020') + findAcctBalance('1040');
    const arPaise = findAcctBalance('1100');
    const apPaise = findAcctBalance('2010');
    const unearnedPaise = findAcctBalance('2110');
    const outputGstPaise =
      findAcctBalance('2210') + findAcctBalance('2220') + findAcctBalance('2230');

    const nowUtc = parseIsoDateStrict(to);
    const activePeriod =
      periods.find((p) => p.startDate <= nowUtc && p.endDate >= nowUtc) ?? null;

    const exp = organization.currencyExponent;
    const cur = organization.baseCurrency;

    return {
      organizationId: organization.id,
      legalEntityId: legalEntity.id,
      legalEntityName: legalEntity.legalName,
      currency: cur,
      currencyExponent: exp,
      dateRange: { from, to },
      initialized: accountsCount > 0,
      accountsCount,
      postedJournalsCount: postedCount,
      pendingApprovalsCount: pendingCount,
      isDemoDatasetPresent: settings?.isDemoDatasetPresent ?? false,
      activePeriod: activePeriod
        ? {
            id: activePeriod.id,
            code: activePeriod.code,
            name: activePeriod.name,
            status: activePeriod.status,
            startDate: formatDateIso(activePeriod.startDate),
            endDate: formatDateIso(activePeriod.endDate),
          }
        : null,
      simpleCards: {
        cashAndBank: toMoney(cashAndBankPaise, cur, exp),
        periodRevenue: pnl.totals.totalIncome,
        periodExpenses: pnl.totals.totalAllExpenses,
        netProfit: pnl.totals.netProfit,
        accountsReceivable: toMoney(arPaise, cur, exp),
        accountsPayable: toMoney(apPaise, cur, exp),
        unearnedRevenue: toMoney(unearnedPaise, cur, exp),
        outputGstPayable: toMoney(outputGstPaise, cur, exp),
      },
      health: {
        trialBalanceIsBalanced: tb.isBalanced,
        trialBalanceVariance: tb.difference,
        balanceSheetIsBalanced: bs.isBalanced,
        balanceSheetVariance: bs.reconciliationDifference,
      },
      recentPostedJournals: recentJournals.map((j) => ({
        id: j.id,
        voucherNumber: j.voucherNumber,
        postingDate: formatDateIso(j.postingDate),
        description: j.description,
        entryType: j.entryType,
        currency: j.currency,
        isDemoData: j.isDemoData,
        amount: toMoney(j.totalDebitPaise, j.currency, exp),
      })),
    };
  }

  async getGeneralLedger(
    organizationId: string,
    params: {
      legalEntityId?: string;
      accountId: string;
      from?: string;
      to?: string;
      branchId?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      params.legalEntityId,
    );
    if (!params.accountId) {
      throw new BadRequestException('accountId is required for General Ledger.');
    }
    const account = await this.prisma.account.findFirst({
      where: { id: params.accountId, legalEntityId: legalEntity.id },
    });
    if (!account) {
      throw new BadRequestException('Account not found inside this legal entity.');
    }

    const fromDate = params.from ? parseIsoDateStrict(params.from) : null;
    const toDate = params.to ? parseIsoDateStrict(params.to) : null;
    const limit = Math.min(Math.max(params.limit ?? 50, 1), 500);
    const page = Math.max(params.page ?? 1, 1);
    const offset = (page - 1) * limit;

    let openingSigned = 0n;
    if (fromDate) {
      const [openAgg] = await this.prisma.$queryRaw<
        Array<{ debitSum: bigint; creditSum: bigint }>
      >`
        SELECT COALESCE(SUM(jl."debitPaise"), 0)::bigint AS "debitSum",
               COALESCE(SUM(jl."creditPaise"), 0)::bigint AS "creditSum"
        FROM "JournalLine" jl
        JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
        WHERE jl."accountId" = ${account.id}
          AND je."legalEntityId" = ${legalEntity.id}
          AND je.status = 'POSTED'
          AND je."postingDate" < ${fromDate}::date
          AND (${params.branchId ?? null}::text IS NULL OR jl."branchId" = ${params.branchId ?? null})
      `;
      if (openAgg) {
        const d = BigInt(openAgg.debitSum);
        const c = BigInt(openAgg.creditSum);
        openingSigned = account.normalBalance === 'DEBIT' ? d - c : c - d;
      }
    }

    const [countRow] = await this.prisma.$queryRaw<Array<{ total: bigint }>>`
      SELECT COUNT(*)::bigint AS total
      FROM "JournalLine" jl
      JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
      WHERE jl."accountId" = ${account.id}
        AND je."legalEntityId" = ${legalEntity.id}
        AND je.status = 'POSTED'
        AND (${fromDate}::date IS NULL OR je."postingDate" >= ${fromDate}::date)
        AND (${toDate}::date IS NULL OR je."postingDate" <= ${toDate}::date)
        AND (${params.branchId ?? null}::text IS NULL OR jl."branchId" = ${params.branchId ?? null})
    `;
    const totalRows = Number(countRow?.total ?? 0n);

    // Fetch cumulative prior-page delta when offset > 0 so page >= 2 running balance stays 100% exact
    let runningBalance = openingSigned;
    if (offset > 0) {
      const [priorRows] = await this.prisma.$queryRaw<
        Array<{ debitSum: bigint; creditSum: bigint }>
      >`
        SELECT COALESCE(SUM(sub."debitPaise"), 0)::bigint AS "debitSum",
               COALESCE(SUM(sub."creditPaise"), 0)::bigint AS "creditSum"
        FROM (
          SELECT jl."debitPaise", jl."creditPaise"
          FROM "JournalLine" jl
          JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
          WHERE jl."accountId" = ${account.id}
            AND je."legalEntityId" = ${legalEntity.id}
            AND je.status = 'POSTED'
            AND (${fromDate}::date IS NULL OR je."postingDate" >= ${fromDate}::date)
            AND (${toDate}::date IS NULL OR je."postingDate" <= ${toDate}::date)
            AND (${params.branchId ?? null}::text IS NULL OR jl."branchId" = ${params.branchId ?? null})
          ORDER BY je."postingDate" ASC, je."postedAt" ASC NULLS LAST, je."voucherNumber" ASC, jl."lineOrder" ASC, jl.id ASC
          LIMIT ${offset}
        ) sub
      `;
      if (priorRows) {
        const pd = BigInt(priorRows.debitSum);
        const pc = BigInt(priorRows.creditSum);
        runningBalance += account.normalBalance === 'DEBIT' ? pd - pc : pc - pd;
      }
    }

    const rows = await this.prisma.$queryRaw<
      Array<{
        lineId: string;
        journalId: string;
        voucherNumber: string | null;
        postingDate: Date;
        entryDescription: string;
        lineDescription: string | null;
        referenceNumber: string | null;
        entryType: string;
        branchName: string | null;
        debitPaise: bigint;
        creditPaise: bigint;
      }>
    >`
      SELECT jl.id AS "lineId",
             je.id AS "journalId",
             je."voucherNumber",
             je."postingDate",
             je.description AS "entryDescription",
             jl.description AS "lineDescription",
             je."referenceNumber",
             je."entryType"::text AS "entryType",
             b.name AS "branchName",
             jl."debitPaise",
             jl."creditPaise"
      FROM "JournalLine" jl
      JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
      LEFT JOIN "Branch" b ON b.id = jl."branchId"
      WHERE jl."accountId" = ${account.id}
        AND je."legalEntityId" = ${legalEntity.id}
        AND je.status = 'POSTED'
        AND (${fromDate}::date IS NULL OR je."postingDate" >= ${fromDate}::date)
        AND (${toDate}::date IS NULL OR je."postingDate" <= ${toDate}::date)
        AND (${params.branchId ?? null}::text IS NULL OR jl."branchId" = ${params.branchId ?? null})
      ORDER BY je."postingDate" ASC, je."postedAt" ASC NULLS LAST, je."voucherNumber" ASC, jl."lineOrder" ASC, jl.id ASC
      LIMIT ${limit} OFFSET ${offset}
    `;

    const cur = organization.baseCurrency;
    const exp = organization.currencyExponent;

    let periodDebit = 0n;
    let periodCredit = 0n;
    const mapped = rows.map((r) => {
      const d = BigInt(r.debitPaise);
      const c = BigInt(r.creditPaise);
      periodDebit += d;
      periodCredit += c;
      runningBalance += account.normalBalance === 'DEBIT' ? d - c : c - d;
      return {
        lineId: r.lineId,
        journalId: r.journalId,
        voucherNumber: r.voucherNumber,
        postingDate: formatDateIso(r.postingDate),
        entryType: r.entryType,
        description: r.lineDescription || r.entryDescription,
        entryDescription: r.entryDescription,
        referenceNumber: r.referenceNumber,
        branchName: r.branchName,
        debit: toMoney(d, cur, exp),
        credit: toMoney(c, cur, exp),
        runningBalance: toMoney(runningBalance, cur, exp),
      };
    });

    const [totalPeriodAgg] = await this.prisma.$queryRaw<
      Array<{ debitSum: bigint; creditSum: bigint }>
    >`
      SELECT COALESCE(SUM(jl."debitPaise"), 0)::bigint AS "debitSum",
             COALESCE(SUM(jl."creditPaise"), 0)::bigint AS "creditSum"
      FROM "JournalLine" jl
      JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
      WHERE jl."accountId" = ${account.id}
        AND je."legalEntityId" = ${legalEntity.id}
        AND je.status = 'POSTED'
        AND (${fromDate}::date IS NULL OR je."postingDate" >= ${fromDate}::date)
        AND (${toDate}::date IS NULL OR je."postingDate" <= ${toDate}::date)
        AND (${params.branchId ?? null}::text IS NULL OR jl."branchId" = ${params.branchId ?? null})
    `;
    const totD = BigInt(totalPeriodAgg?.debitSum ?? 0n);
    const totC = BigInt(totalPeriodAgg?.creditSum ?? 0n);
    const closingSigned =
      openingSigned + (account.normalBalance === 'DEBIT' ? totD - totC : totC - totD);

    return {
      organizationId: organization.id,
      legalEntityId: legalEntity.id,
      account: {
        id: account.id,
        code: account.code,
        name: account.name,
        accountType: account.accountType,
        normalBalance: account.normalBalance,
      },
      period: {
        from: params.from ?? null,
        to: params.to ?? null,
        branchId: params.branchId ?? null,
      },
      openingBalance: toMoney(openingSigned, cur, exp),
      periodTotalDebit: toMoney(totD, cur, exp),
      periodTotalCredit: toMoney(totC, cur, exp),
      closingBalance: toMoney(closingSigned, cur, exp),
      pagination: {
        page,
        limit,
        totalRows,
        totalPages: Math.max(1, Math.ceil(totalRows / limit)),
      },
      entries: mapped,
    };
  }

  private async fetchAccountAggregates(
    legalEntityId: string,
    fromDate: Date | null,
    toDate: Date,
    branchId?: string | null,
    excludeYearEndClose = false,
  ): Promise<AccountAggRow[]> {
    const rows = await this.prisma.$queryRaw<
      Array<{
        accountId: string;
        code: string;
        name: string;
        accountType: AccountType;
        subType: string | null;
        normalBalance: 'DEBIT' | 'CREDIT';
        cashFlowCategory: CashFlowCategory;
        isCashAccount: boolean;
        isBankAccount: boolean;
        isContra: boolean;
        openDebit: bigint;
        openCredit: bigint;
        periodDebit: bigint;
        periodCredit: bigint;
      }>
    >`
      SELECT a.id AS "accountId",
             a.code,
             a.name,
             a."accountType",
             a."subType",
             a."normalBalance",
             a."cashFlowCategory",
             a."isCashAccount",
             a."isBankAccount",
             a."isContra",
             COALESCE(SUM(CASE WHEN ${fromDate}::date IS NOT NULL AND je."postingDate" < ${fromDate}::date THEN jl."debitPaise" ELSE 0 END), 0)::bigint AS "openDebit",
             COALESCE(SUM(CASE WHEN ${fromDate}::date IS NOT NULL AND je."postingDate" < ${fromDate}::date THEN jl."creditPaise" ELSE 0 END), 0)::bigint AS "openCredit",
             COALESCE(SUM(CASE WHEN (${fromDate}::date IS NULL OR je."postingDate" >= ${fromDate}::date) AND je."postingDate" <= ${toDate}::date THEN jl."debitPaise" ELSE 0 END), 0)::bigint AS "periodDebit",
             COALESCE(SUM(CASE WHEN (${fromDate}::date IS NULL OR je."postingDate" >= ${fromDate}::date) AND je."postingDate" <= ${toDate}::date THEN jl."creditPaise" ELSE 0 END), 0)::bigint AS "periodCredit"
      FROM "Account" a
      LEFT JOIN "JournalLine" jl ON jl."accountId" = a.id
        AND (${branchId ?? null}::text IS NULL OR jl."branchId" = ${branchId ?? null})
      LEFT JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
        AND je."legalEntityId" = ${legalEntityId}
        AND je.status = 'POSTED'
        AND je."postingDate" <= ${toDate}::date
        AND (
          ${excludeYearEndClose} = false
          OR (
            je."entryType" <> 'YEAR_END_CLOSE'
            AND NOT EXISTS (
              SELECT 1
              FROM "JournalReversal" jr
              JOIN "JournalEntry" orig ON orig.id = jr."originalJournalId"
              WHERE jr."reversalJournalId" = je.id
                AND orig."entryType" = 'YEAR_END_CLOSE'
            )
          )
        )
      WHERE a."legalEntityId" = ${legalEntityId}
        AND a."isGroup" = false
      GROUP BY a.id, a.code, a.name, a."accountType", a."subType", a."normalBalance", a."cashFlowCategory", a."isCashAccount", a."isBankAccount", a."isContra", a."displayOrder"
      ORDER BY a."displayOrder" ASC, a.code ASC
    `;
    return rows.map((r) => ({
      ...r,
      openDebit: BigInt(r.openDebit),
      openCredit: BigInt(r.openCredit),
      periodDebit: BigInt(r.periodDebit),
      periodCredit: BigInt(r.periodCredit),
    }));
  }

  async getTrialBalance(
    organizationId: string,
    legalEntityId?: string,
    fromStr?: string,
    toStr?: string,
    includeZero = false,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      legalEntityId,
    );
    const cur = organization.baseCurrency;
    const exp = organization.currencyExponent;
    const toDate = parseIsoDateStrict(toStr ?? formatDateIso(new Date()));
    const fromDate = fromStr ? parseIsoDateStrict(fromStr) : null;

    const rows = await this.fetchAccountAggregates(legalEntity.id, fromDate, toDate);

    let sumOpenDebit = 0n;
    let sumOpenCredit = 0n;
    let sumPeriodDebit = 0n;
    let sumPeriodCredit = 0n;
    let sumCloseDebit = 0n;
    let sumCloseCredit = 0n;

    const mapped: Array<{
      accountId: string;
      code: string;
      name: string;
      accountType: AccountType;
      normalBalance: 'DEBIT' | 'CREDIT';
      openingDebit: ReturnType<typeof toMoney>;
      openingCredit: ReturnType<typeof toMoney>;
      periodDebit: ReturnType<typeof toMoney>;
      periodCredit: ReturnType<typeof toMoney>;
      closingDebit: ReturnType<typeof toMoney>;
      closingCredit: ReturnType<typeof toMoney>;
    }> = [];
    for (const r of rows) {
      const openNet = r.openDebit - r.openCredit;
      const openDebit = openNet > 0n ? openNet : 0n;
      const openCredit = openNet < 0n ? -openNet : 0n;

      const totNet = r.openDebit + r.periodDebit - (r.openCredit + r.periodCredit);
      const closeDebit = totNet > 0n ? totNet : 0n;
      const closeCredit = totNet < 0n ? -totNet : 0n;

      const hasMovement =
        openDebit > 0n ||
        openCredit > 0n ||
        r.periodDebit > 0n ||
        r.periodCredit > 0n ||
        closeDebit > 0n ||
        closeCredit > 0n;

      sumOpenDebit += openDebit;
      sumOpenCredit += openCredit;
      sumPeriodDebit += r.periodDebit;
      sumPeriodCredit += r.periodCredit;
      sumCloseDebit += closeDebit;
      sumCloseCredit += closeCredit;

      if (!includeZero && !hasMovement) continue;

      mapped.push({
        accountId: r.accountId,
        code: r.code,
        name: r.name,
        accountType: r.accountType,
        normalBalance: r.normalBalance,
        openingDebit: toMoney(openDebit, cur, exp),
        openingCredit: toMoney(openCredit, cur, exp),
        periodDebit: toMoney(r.periodDebit, cur, exp),
        periodCredit: toMoney(r.periodCredit, cur, exp),
        closingDebit: toMoney(closeDebit, cur, exp),
        closingCredit: toMoney(closeCredit, cur, exp),
      });
    }

    const difference = sumCloseDebit - sumCloseCredit;

    return {
      organizationId: organization.id,
      legalEntityId: legalEntity.id,
      from: fromStr ?? null,
      to: formatDateIso(toDate),
      currency: cur,
      rows: mapped,
      totals: {
        openingDebit: toMoney(sumOpenDebit, cur, exp),
        openingCredit: toMoney(sumOpenCredit, cur, exp),
        periodDebit: toMoney(sumPeriodDebit, cur, exp),
        periodCredit: toMoney(sumPeriodCredit, cur, exp),
        closingDebit: toMoney(sumCloseDebit, cur, exp),
        closingCredit: toMoney(sumCloseCredit, cur, exp),
      },
      difference: toMoney(difference, cur, exp),
      isBalanced: difference === 0n && sumPeriodDebit === sumPeriodCredit,
    };
  }

  private async computePnlPeriod(
    legalEntityId: string,
    cur: string,
    exp: number,
    fromDate: Date,
    toDate: Date,
    branchId?: string,
  ) {
    const rows = await this.fetchAccountAggregates(
      legalEntityId,
      fromDate,
      toDate,
      branchId ?? null,
      true, // exclude YEAR_END_CLOSE
    );

    type PnlRow = {
      accountId: string;
      code: string;
      name: string;
      amount: ReturnType<typeof toMoney>;
      amountPaise: bigint;
    };
    const incomeRows: PnlRow[] = [];
    const cogsRows: PnlRow[] = [];
    const operatingExpenseRows: PnlRow[] = [];
    const nonOperatingExpenseRows: PnlRow[] = [];

    let totalIncome = 0n;
    let totalCogs = 0n;
    let totalOperatingExpenses = 0n;
    let totalNonOperatingExpenses = 0n;

    for (const r of rows) {
      if (r.accountType === 'INCOME') {
        const amt = r.periodCredit - r.periodDebit;
        if (amt !== 0n) {
          totalIncome += amt;
          incomeRows.push({ accountId: r.accountId, code: r.code, name: r.name, amount: toMoney(amt, cur, exp), amountPaise: amt });
        }
      } else if (r.accountType === 'COGS') {
        const amt = r.periodDebit - r.periodCredit;
        if (amt !== 0n) {
          totalCogs += amt;
          cogsRows.push({ accountId: r.accountId, code: r.code, name: r.name, amount: toMoney(amt, cur, exp), amountPaise: amt });
        }
      } else if (r.accountType === 'EXPENSE') {
        const amt = r.periodDebit - r.periodCredit;
        if (amt !== 0n) {
          const isDeprOrInt =
            r.subType === 'FINANCE_COST' ||
            r.subType === 'DEPRECIATION' ||
            r.code === '6090' ||
            r.code === '6100';
          if (isDeprOrInt) {
            totalNonOperatingExpenses += amt;
            nonOperatingExpenseRows.push({ accountId: r.accountId, code: r.code, name: r.name, amount: toMoney(amt, cur, exp), amountPaise: amt });
          } else {
            totalOperatingExpenses += amt;
            operatingExpenseRows.push({ accountId: r.accountId, code: r.code, name: r.name, amount: toMoney(amt, cur, exp), amountPaise: amt });
          }
        }
      }
    }

    const grossProfit = totalIncome - totalCogs;
    const operatingEbitda = grossProfit - totalOperatingExpenses;
    const totalAllExpenses = totalOperatingExpenses + totalNonOperatingExpenses;
    const netProfit = grossProfit - totalAllExpenses;

    return {
      incomeRows,
      cogsRows,
      operatingExpenseRows,
      nonOperatingExpenseRows,
      totalIncome,
      totalCogs,
      grossProfit,
      totalOperatingExpenses,
      operatingEbitda,
      totalNonOperatingExpenses,
      totalAllExpenses,
      netProfit,
    };
  }

  async getProfitAndLoss(
    organizationId: string,
    legalEntityId?: string,
    fromStr?: string,
    toStr?: string,
    branchId?: string,
    compareFromStr?: string,
    compareToStr?: string,
    includeMonthly = false,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      legalEntityId,
    );
    const cur = organization.baseCurrency;
    const exp = organization.currencyExponent;
    const todayIso = formatDateIso(new Date());
    const fromIso = fromStr ?? `${todayIso.slice(0, 7)}-01`;
    const toIso = toStr ?? todayIso;
    const fromDate = parseIsoDateStrict(fromIso);
    const toDate = parseIsoDateStrict(toIso);

    const current = await this.computePnlPeriod(
      legalEntity.id,
      cur,
      exp,
      fromDate,
      toDate,
      branchId,
    );

    let comparison: null | {
      from: string;
      to: string;
      totalIncome: ReturnType<typeof toMoney>;
      grossProfit: ReturnType<typeof toMoney>;
      operatingEbitda: ReturnType<typeof toMoney>;
      netProfit: ReturnType<typeof toMoney>;
      variances: {
        incomeVariancePct: string | null;
        grossProfitVariancePct: string | null;
        netProfitVariancePct: string | null;
      };
    } = null;

    if (compareFromStr && compareToStr) {
      const prior = await this.computePnlPeriod(
        legalEntity.id,
        cur,
        exp,
        parseIsoDateStrict(compareFromStr),
        parseIsoDateStrict(compareToStr),
        branchId,
      );
      comparison = {
        from: compareFromStr,
        to: compareToStr,
        totalIncome: toMoney(prior.totalIncome, cur, exp),
        grossProfit: toMoney(prior.grossProfit, cur, exp),
        operatingEbitda: toMoney(prior.operatingEbitda, cur, exp),
        netProfit: toMoney(prior.netProfit, cur, exp),
        variances: {
          incomeVariancePct: MoneyHelper.calculateVariancePctString(
            current.totalIncome,
            prior.totalIncome,
          ),
          grossProfitVariancePct: MoneyHelper.calculateVariancePctString(
            current.grossProfit,
            prior.grossProfit,
          ),
          netProfitVariancePct: MoneyHelper.calculateVariancePctString(
            current.netProfit,
            prior.netProfit,
          ),
        },
      };
    }

    let monthlyBreakdown: Array<{
      month: string;
      income: ReturnType<typeof toMoney>;
      cogs: ReturnType<typeof toMoney>;
      expenses: ReturnType<typeof toMoney>;
      netProfit: ReturnType<typeof toMoney>;
    }> = [];

    if (includeMonthly) {
      const monthlyRaw = await this.prisma.$queryRaw<
        Array<{
          ym: string;
          incomeCreditMinusDebit: bigint;
          cogsDebitMinusCredit: bigint;
          expenseDebitMinusCredit: bigint;
        }>
      >`
        SELECT TO_CHAR(je."postingDate", 'YYYY-MM') AS ym,
               COALESCE(SUM(CASE WHEN a."accountType" = 'INCOME' THEN jl."creditPaise" - jl."debitPaise" ELSE 0 END), 0)::bigint AS "incomeCreditMinusDebit",
               COALESCE(SUM(CASE WHEN a."accountType" = 'COGS' THEN jl."debitPaise" - jl."creditPaise" ELSE 0 END), 0)::bigint AS "cogsDebitMinusCredit",
               COALESCE(SUM(CASE WHEN a."accountType" = 'EXPENSE' THEN jl."debitPaise" - jl."creditPaise" ELSE 0 END), 0)::bigint AS "expenseDebitMinusCredit"
        FROM "JournalLine" jl
        JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
        JOIN "Account" a ON a.id = jl."accountId"
        WHERE je."legalEntityId" = ${legalEntity.id}
          AND je.status = 'POSTED'
          AND je."entryType" <> 'YEAR_END_CLOSE'
          AND NOT EXISTS (
            SELECT 1
            FROM "JournalReversal" jr
            JOIN "JournalEntry" orig ON orig.id = jr."originalJournalId"
            WHERE jr."reversalJournalId" = je.id
              AND orig."entryType" = 'YEAR_END_CLOSE'
          )
          AND je."postingDate" >= ${fromDate}::date
          AND je."postingDate" <= ${toDate}::date
          AND (${branchId ?? null}::text IS NULL OR jl."branchId" = ${branchId ?? null})
          AND a."accountType" IN ('INCOME', 'COGS', 'EXPENSE')
        GROUP BY TO_CHAR(je."postingDate", 'YYYY-MM')
        ORDER BY ym ASC
      `;
      monthlyBreakdown = monthlyRaw.map((m) => {
        const inc = BigInt(m.incomeCreditMinusDebit);
        const cogs = BigInt(m.cogsDebitMinusCredit);
        const expAmt = BigInt(m.expenseDebitMinusCredit);
        const np = inc - cogs - expAmt;
        return {
          month: m.ym,
          income: toMoney(inc, cur, exp),
          cogs: toMoney(cogs, cur, exp),
          expenses: toMoney(expAmt, cur, exp),
          netProfit: toMoney(np, cur, exp),
        };
      });
    }

    const stripPaise = (
      arr: Array<{ accountId: string; code: string; name: string; amount: ReturnType<typeof toMoney> }>,
    ) => arr.map(({ accountId, code, name, amount }) => ({ accountId, code, name, amount }));

    return {
      organizationId: organization.id,
      legalEntityId: legalEntity.id,
      branchId: branchId ?? null,
      period: { from: fromIso, to: toIso },
      currency: cur,
      sections: {
        income: stripPaise(current.incomeRows),
        cogs: stripPaise(current.cogsRows),
        operatingExpenses: stripPaise(current.operatingExpenseRows),
        financeAndDepreciation: stripPaise(current.nonOperatingExpenseRows),
      },
      totals: {
        totalIncome: toMoney(current.totalIncome, cur, exp),
        totalCogs: toMoney(current.totalCogs, cur, exp),
        grossProfit: toMoney(current.grossProfit, cur, exp),
        totalOperatingExpenses: toMoney(current.totalOperatingExpenses, cur, exp),
        operatingEbitda: toMoney(current.operatingEbitda, cur, exp),
        totalFinanceAndDepreciation: toMoney(current.totalNonOperatingExpenses, cur, exp),
        totalAllExpenses: toMoney(current.totalAllExpenses, cur, exp),
        netProfit: toMoney(current.netProfit, cur, exp),
      },
      margins: {
        grossMarginPct: MoneyHelper.calculateRatioPctString(
          current.grossProfit,
          current.totalIncome,
        ),
        ebitdaMarginPct: MoneyHelper.calculateRatioPctString(
          current.operatingEbitda,
          current.totalIncome,
        ),
        netMarginPct: MoneyHelper.calculateRatioPctString(
          current.netProfit,
          current.totalIncome,
        ),
      },
      comparison,
      monthlyBreakdown,
    };
  }

  async getBalanceSheet(
    organizationId: string,
    legalEntityId?: string,
    asOfStr?: string,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      legalEntityId,
    );
    const cur = organization.baseCurrency;
    const exp = organization.currencyExponent;
    const asOfIso = asOfStr ?? formatDateIso(new Date());
    const asOfDate = parseIsoDateStrict(asOfIso);

    const rows = await this.fetchAccountAggregates(legalEntity.id, null, asOfDate);

    const assetRows: Array<{
      accountId: string;
      code: string;
      name: string;
      subType: string | null;
      isContra: boolean;
      balance: ReturnType<typeof toMoney>;
    }> = [];
    const liabilityRows: Array<{
      accountId: string;
      code: string;
      name: string;
      subType: string | null;
      balance: ReturnType<typeof toMoney>;
    }> = [];
    const equityRows: Array<{
      accountId: string;
      code: string;
      name: string;
      subType: string | null;
      isContra: boolean;
      balance: ReturnType<typeof toMoney>;
    }> = [];

    let totalAssets = 0n;
    let totalLiabilities = 0n;
    let totalEquityAccounts = 0n;
    let unreconciledMigrationOffset = 0n;
    let unclosedCurrentEarnings = 0n;

    for (const r of rows) {
      const dr = r.periodDebit;
      const cr = r.periodCredit;
      if (r.accountType === 'ASSET') {
        // Contra-asset 1519 reduces Total Assets naturally via dr - cr
        const assetVal = dr - cr;
        if (assetVal !== 0n || r.isCashAccount || r.isBankAccount || r.code === '1100' || r.code === '1510') {
          totalAssets += assetVal;
          assetRows.push({
            accountId: r.accountId,
            code: r.code,
            name: r.name,
            subType: r.subType,
            isContra: r.isContra,
            balance: toMoney(assetVal, cur, exp),
          });
        }
      } else if (r.accountType === 'LIABILITY') {
        const liabVal = cr - dr;
        if (liabVal !== 0n || r.code === '2010' || r.code === '2110') {
          totalLiabilities += liabVal;
          liabilityRows.push({
            accountId: r.accountId,
            code: r.code,
            name: r.name,
            subType: r.subType,
            balance: toMoney(liabVal, cur, exp),
          });
        }
      } else if (r.accountType === 'EQUITY') {
        // 3900 Opening Balance Offset is an explicit reconciliation suspense line, never Genuine Owner Equity
        const eqVal = cr - dr;
        if (r.code === '3900') {
          unreconciledMigrationOffset += eqVal;
        } else if (eqVal !== 0n || r.code === '3010' || r.code === '3100') {
          totalEquityAccounts += eqVal;
          equityRows.push({
            accountId: r.accountId,
            code: r.code,
            name: r.name,
            subType: r.subType,
            isContra: r.isContra,
            balance: toMoney(eqVal, cur, exp),
          });
        }
      } else if (r.accountType === 'INCOME') {
        // YEAR_END_CLOSE already zeros closed FY P&L accounts into 3100 Retained Earnings!
        unclosedCurrentEarnings += cr - dr;
      } else if (r.accountType === 'COGS' || r.accountType === 'EXPENSE') {
        unclosedCurrentEarnings -= dr - cr;
      }
    }

    const genuineOwnerEquity = totalEquityAccounts + unclosedCurrentEarnings;
    const totalEquityWithOffset = genuineOwnerEquity + unreconciledMigrationOffset;
    const totalLiabilitiesAndEquity = totalLiabilities + totalEquityWithOffset;
    const diff = totalAssets - totalLiabilitiesAndEquity;

    return {
      organizationId: organization.id,
      legalEntityId: legalEntity.id,
      asOf: asOfIso,
      currency: cur,
      currentEarningsPolicy:
        'Unclosed P&L balances through asOfDate are summed alongside 3100 Retained Earnings (closed FYs zero via YEAR_END_CLOSE), preventing double counting.',
      assets: {
        rows: assetRows,
        total: toMoney(totalAssets, cur, exp),
      },
      liabilities: {
        rows: liabilityRows,
        total: toMoney(totalLiabilities, cur, exp),
      },
      equity: {
        rows: equityRows,
        totalAccountEquity: toMoney(totalEquityAccounts, cur, exp),
        unclosedCurrentPeriodEarnings: toMoney(unclosedCurrentEarnings, cur, exp),
        genuineOwnerEquity: toMoney(genuineOwnerEquity, cur, exp),
        unreconciledMigrationOffset: toMoney(unreconciledMigrationOffset, cur, exp),
        hasUnreconciledOffset: unreconciledMigrationOffset !== 0n,
        total: toMoney(totalEquityWithOffset, cur, exp),
      },
      totalLiabilitiesAndEquity: toMoney(totalLiabilitiesAndEquity, cur, exp),
      reconciliationDifference: toMoney(diff, cur, exp),
      isBalanced: diff === 0n,
    };
  }

  async getCashFlow(
    organizationId: string,
    legalEntityId?: string,
    fromStr?: string,
    toStr?: string,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      legalEntityId,
    );
    const cur = organization.baseCurrency;
    const exp = organization.currencyExponent;
    const todayIso = formatDateIso(new Date());
    const fromIso = fromStr ?? `${todayIso.slice(0, 7)}-01`;
    const toIso = toStr ?? todayIso;
    const fromDate = parseIsoDateStrict(fromIso);
    const toDate = parseIsoDateStrict(toIso);

    const cashAccounts = await this.prisma.account.findMany({
      where: {
        legalEntityId: legalEntity.id,
        OR: [{ isCashAccount: true }, { isBankAccount: true }],
      },
      select: { id: true, code: true, name: true },
    });
    const cashIds = new Set(cashAccounts.map((a) => a.id));

    const [openRow] = await this.prisma.$queryRaw<
      Array<{ netCash: bigint }>
    >`
      SELECT COALESCE(SUM(jl."debitPaise" - jl."creditPaise"), 0)::bigint AS "netCash"
      FROM "JournalLine" jl
      JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
      JOIN "Account" a ON a.id = jl."accountId"
      WHERE je."legalEntityId" = ${legalEntity.id}
        AND je.status = 'POSTED'
        AND je."postingDate" < ${fromDate}::date
        AND (a."isCashAccount" = true OR a."isBankAccount" = true)
    `;
    const openingCash = BigInt(openRow?.netCash ?? 0n);

    // Fetch all POSTED entries in period that touch at least one cash/bank account
    const entriesWithCash = await this.prisma.journalEntry.findMany({
      where: {
        legalEntityId: legalEntity.id,
        status: 'POSTED',
        postingDate: { gte: fromDate, lte: toDate },
        lines: {
          some: {
            account: { OR: [{ isCashAccount: true }, { isBankAccount: true }] },
          },
        },
      },
      include: {
        lines: {
          include: {
            account: {
              select: {
                id: true,
                code: true,
                name: true,
                cashFlowCategory: true,
                isCashAccount: true,
                isBankAccount: true,
              },
            },
          },
        },
      },
      orderBy: [{ postingDate: 'asc' }, { voucherNumber: 'asc' }],
    });

    const buckets: Record<'OPERATING' | 'INVESTING' | 'FINANCING' | 'UNCLASSIFIED', bigint> = {
      OPERATING: 0n,
      INVESTING: 0n,
      FINANCING: 0n,
      UNCLASSIFIED: 0n,
    };

    const byAccount: Record<
      string,
      { code: string; name: string; category: string; netCashPaise: bigint }
    > = {};
    const internalTransfers: Array<{
      journalId: string;
      voucherNumber: string | null;
      postingDate: string;
      description: string;
      amount: ReturnType<typeof toMoney>;
    }> = [];

    for (const je of entriesWithCash) {
      const cashLines = je.lines.filter((l) => cashIds.has(l.accountId));
      const nonCashLines = je.lines.filter((l) => !cashIds.has(l.accountId));

      if (nonCashLines.length === 0) {
        // Pure intra-cash transfer (e.g. Cash Deposit 1010 -> Bank 1020)
        const transferGross = cashLines.reduce((acc, l) => acc + l.debitPaise, 0n);
        internalTransfers.push({
          journalId: je.id,
          voucherNumber: je.voucherNumber,
          postingDate: formatDateIso(je.postingDate),
          description: je.description,
          amount: toMoney(transferGross, cur, exp),
        });
        continue;
      }

      // Sum(cash DR - CR) across entry equals Sum(non-cash CR - DR) exactly for balanced entries!
      // If an entry mixes partial cash & partial non-cash clearing (rare), proportioning guarantees reconciliation.
      const cashNetForEntry = cashLines.reduce(
        (acc, l) => acc + l.debitPaise - l.creditPaise,
        0n,
      );
      const nonCashCounterSum = nonCashLines.reduce(
        (acc, l) => acc + l.creditPaise - l.debitPaise,
        0n,
      );

      if (cashNetForEntry === nonCashCounterSum) {
        for (const ncl of nonCashLines) {
          const effect = ncl.creditPaise - ncl.debitPaise;
          if (effect === 0n) continue;
          const cat = ncl.account.cashFlowCategory;
          const bucketKey =
            cat === 'OPERATING' || cat === 'INVESTING' || cat === 'FINANCING'
              ? cat
              : 'UNCLASSIFIED';
          buckets[bucketKey] += effect;
          const mapKey = `${bucketKey}:${ncl.account.code}`;
          if (!byAccount[mapKey]) {
            byAccount[mapKey] = {
              code: ncl.account.code,
              name: ncl.account.name,
              category: bucketKey,
              netCashPaise: 0n,
            };
          }
          byAccount[mapKey].netCashPaise += effect;
        }
      } else {
        // Fallback exact attribution when cash pool lines != non-cash sum
        const firstCat = nonCashLines[0]?.account.cashFlowCategory;
        const bucketKey =
          firstCat === 'OPERATING' ||
          firstCat === 'INVESTING' ||
          firstCat === 'FINANCING'
            ? firstCat
            : 'UNCLASSIFIED';
        buckets[bucketKey] += cashNetForEntry;
      }
    }

    const netCashChange =
      buckets.OPERATING +
      buckets.INVESTING +
      buckets.FINANCING +
      buckets.UNCLASSIFIED;
    const closingCash = openingCash + netCashChange;

    const [actualCloseRow] = await this.prisma.$queryRaw<
      Array<{ netCash: bigint }>
    >`
      SELECT COALESCE(SUM(jl."debitPaise" - jl."creditPaise"), 0)::bigint AS "netCash"
      FROM "JournalLine" jl
      JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
      JOIN "Account" a ON a.id = jl."accountId"
      WHERE je."legalEntityId" = ${legalEntity.id}
        AND je.status = 'POSTED'
        AND je."postingDate" <= ${toDate}::date
        AND (a."isCashAccount" = true OR a."isBankAccount" = true)
    `;
    const ledgerClosingCash = BigInt(actualCloseRow?.netCash ?? 0n);

    const filterGroup = (cat: string) =>
      Object.values(byAccount)
        .filter((r) => r.category === cat && r.netCashPaise !== 0n)
        .sort((a, b) => a.code.localeCompare(b.code))
        .map((r) => ({
          code: r.code,
          name: r.name,
          netCash: toMoney(r.netCashPaise, cur, exp),
        }));

    return {
      organizationId: organization.id,
      legalEntityId: legalEntity.id,
      period: { from: fromIso, to: toIso },
      currency: cur,
      cashAccountsPool: cashAccounts,
      openingCash: toMoney(openingCash, cur, exp),
      operating: {
        lines: filterGroup('OPERATING'),
        total: toMoney(buckets.OPERATING, cur, exp),
      },
      investing: {
        lines: filterGroup('INVESTING'),
        total: toMoney(buckets.INVESTING, cur, exp),
      },
      financing: {
        lines: filterGroup('FINANCING'),
        total: toMoney(buckets.FINANCING, cur, exp),
      },
      unclassified: {
        lines: filterGroup('UNCLASSIFIED'),
        total: toMoney(buckets.UNCLASSIFIED, cur, exp),
      },
      hasUnclassifiedCashLines: buckets.UNCLASSIFIED !== 0n,
      internalTransfersExcludedFromNetCash: internalTransfers,
      netCashChange: toMoney(netCashChange, cur, exp),
      closingCash: toMoney(closingCash, cur, exp),
      ledgerClosingCash: toMoney(ledgerClosingCash, cur, exp),
      isReconciled: closingCash === ledgerClosingCash,
    };
  }

  async getOwnerEquity(
    organizationId: string,
    legalEntityId?: string,
    fromStr?: string,
    toStr?: string,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      legalEntityId,
    );
    const cur = organization.baseCurrency;
    const exp = organization.currencyExponent;
    const todayIso = formatDateIso(new Date());
    const fromIso = fromStr ?? `${todayIso.slice(0, 4)}-04-01`;
    const toIso = toStr ?? todayIso;
    const fromDate = parseIsoDateStrict(fromIso);
    const toDate = parseIsoDateStrict(toIso);

    const dayBeforeFrom = new Date(fromDate.getTime() - 86400000);
    const openingBs = await this.getBalanceSheet(
      organization.id,
      legalEntity.id,
      formatDateIso(dayBeforeFrom),
    );
    const openingEquity = BigInt(openingBs.equity.total.amountPaiseStr);

    const rows = await this.fetchAccountAggregates(
      legalEntity.id,
      fromDate,
      toDate,
      null,
      false,
    );

    let capitalAdded = 0n;
    let drawingsTaken = 0n;
    let openingOffsetChange = 0n;
    let retainedAdj = 0n;

    for (const r of rows) {
      if (r.accountType !== 'EQUITY') continue;
      if (r.code === '3010' || r.code === '3020') {
        capitalAdded += r.periodCredit - r.periodDebit;
      } else if (r.code === '3030') {
        drawingsTaken += r.periodDebit - r.periodCredit;
      } else if (r.code === '3900') {
        openingOffsetChange += r.periodCredit - r.periodDebit;
      } else {
        // Retained earnings excluding YEAR_END_CLOSE is rare manual adjustment; note YEAR_END_CLOSE zeroing cancels P&L
        retainedAdj += r.periodCredit - r.periodDebit;
      }
    }

    // Period P&L net profit (INCLUDING effect of any YEAR_END_CLOSE offsets would cancel retainedAdj!)
    // Exact equity conservation check:
    // Closing Equity (Balance Sheet as of toDate) === Opening Equity (< fromDate) + Capital + Retained + Offset + PnlWithoutClose - Drawings
    const pnl = await this.computePnlPeriod(legalEntity.id, cur, exp, fromDate, toDate);
    // Note: if a YEAR_END_CLOSE happened inside [fromDate, toDate], retainedAdj equals ClosedFYProfit while P&L excludes YEAR_END_CLOSE!
    // Wait: if FY closed on Mar 31 INSIDE [from, to], closing 4xxx->3100 keeps total equity invariant (4xxx down, 3100 up)!
    // Using netChange from actual non-closing P&L PLUS non-closing equity changes avoids double-counting 3100 YEAR_END_CLOSE transfer!
    const [yearEndCloseRetainedRow] = await this.prisma.$queryRaw<
      Array<{ closeTransfer: bigint }>
    >`
      SELECT COALESCE(SUM(jl."creditPaise" - jl."debitPaise"), 0)::bigint AS "closeTransfer"
      FROM "JournalLine" jl
      JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
      JOIN "Account" a ON a.id = jl."accountId"
      WHERE je."legalEntityId" = ${legalEntity.id}
        AND je.status = 'POSTED'
        AND (
          je."entryType" = 'YEAR_END_CLOSE'
          OR EXISTS (
            SELECT 1
            FROM "JournalReversal" jr
            JOIN "JournalEntry" orig ON orig.id = jr."originalJournalId"
            WHERE jr."reversalJournalId" = je.id
              AND orig."entryType" = 'YEAR_END_CLOSE'
          )
        )
        AND je."postingDate" >= ${fromDate}::date
        AND je."postingDate" <= ${toDate}::date
        AND a."accountType" = 'EQUITY'
    `;
    const closeTransferOnEquity = BigInt(yearEndCloseRetainedRow?.closeTransfer ?? 0n);
    const manualRetainedOther = retainedAdj - closeTransferOnEquity;

    const netEquityIncrease =
      capitalAdded -
      drawingsTaken +
      pnl.netProfit +
      openingOffsetChange +
      manualRetainedOther;

    const computedClosing = openingEquity + netEquityIncrease;
    const closingBs = await this.getBalanceSheet(
      organization.id,
      legalEntity.id,
      toIso,
    );
    const bsClosingEquity = BigInt(closingBs.equity.total.amountPaiseStr);

    return {
      organizationId: organization.id,
      legalEntityId: legalEntity.id,
      period: { from: fromIso, to: toIso },
      currency: cur,
      openingEquity: toMoney(openingEquity, cur, exp),
      capitalContributions: toMoney(capitalAdded, cur, exp),
      ownerDrawings: toMoney(drawingsTaken, cur, exp),
      netProfitOrLoss: toMoney(pnl.netProfit, cur, exp),
      openingBalanceOffsetMovement: toMoney(openingOffsetChange, cur, exp),
      otherEquityAdjustments: toMoney(manualRetainedOther, cur, exp),
      closingEquity: toMoney(computedClosing, cur, exp),
      balanceSheetEquityAsOfTo: toMoney(bsClosingEquity, cur, exp),
      reconciliationDifference: toMoney(computedClosing - bsClosingEquity, cur, exp),
      isReconciled: computedClosing === bsClosingEquity,
    };
  }

  async exportReportCsv(
    organizationId: string,
    reportType: ReportExportKind,
    query: {
      legalEntityId?: string;
      accountId?: string;
      from?: string;
      to?: string;
      asOf?: string;
      branchId?: string;
    },
  ): Promise<{ filename: string; csv: string }> {
    const lines: string[] = [];

    if (reportType === 'general-ledger') {
      const gl = await this.getGeneralLedger(organizationId, {
        legalEntityId: query.legalEntityId,
        accountId: query.accountId ?? '',
        from: query.from,
        to: query.to,
        branchId: query.branchId,
        page: 1,
        limit: 500,
      });
      lines.push(
        ['PostingDate', 'Voucher', 'Type', 'Branch', 'Description', 'Reference', 'Debit', 'Credit', 'RunningBalance']
          .map(sanitizeCsvCell)
          .join(','),
      );
      for (const row of gl.entries) {
        lines.push(
          [
            row.postingDate,
            row.voucherNumber ?? '',
            row.entryType,
            row.branchName ?? '',
            row.description,
            row.referenceNumber ?? '',
            row.debit.amountDecimal,
            row.credit.amountDecimal,
            row.runningBalance.amountDecimal,
          ]
            .map(sanitizeCsvCell)
            .join(','),
        );
      }
      return {
        filename: `general-ledger-${gl.account.code}.csv`,
        csv: lines.join('\n'),
      };
    }

    if (reportType === 'trial-balance') {
      const tb = await this.getTrialBalance(
        organizationId,
        query.legalEntityId,
        query.from,
        query.to ?? query.asOf,
        false,
      );
      lines.push(
        ['Code', 'AccountName', 'Type', 'OpenDebit', 'OpenCredit', 'PeriodDebit', 'PeriodCredit', 'CloseDebit', 'CloseCredit']
          .map(sanitizeCsvCell)
          .join(','),
      );
      for (const r of tb.rows) {
        lines.push(
          [
            r.code,
            r.name,
            r.accountType,
            r.openingDebit.amountDecimal,
            r.openingCredit.amountDecimal,
            r.periodDebit.amountDecimal,
            r.periodCredit.amountDecimal,
            r.closingDebit.amountDecimal,
            r.closingCredit.amountDecimal,
          ]
            .map(sanitizeCsvCell)
            .join(','),
        );
      }
      return { filename: `trial-balance-${tb.to}.csv`, csv: lines.join('\n') };
    }

    if (reportType === 'profit-and-loss') {
      const pnl = await this.getProfitAndLoss(
        organizationId,
        query.legalEntityId,
        query.from,
        query.to,
        query.branchId,
      );
      lines.push(['Section', 'Code', 'Account', 'Amount'].map(sanitizeCsvCell).join(','));
      for (const r of pnl.sections.income) lines.push(['Income', r.code, r.name, r.amount.amountDecimal].map(sanitizeCsvCell).join(','));
      for (const r of pnl.sections.cogs) lines.push(['COGS', r.code, r.name, r.amount.amountDecimal].map(sanitizeCsvCell).join(','));
      for (const r of pnl.sections.operatingExpenses) lines.push(['OperatingExpense', r.code, r.name, r.amount.amountDecimal].map(sanitizeCsvCell).join(','));
      for (const r of pnl.sections.financeAndDepreciation) lines.push(['InterestAndDepreciation', r.code, r.name, r.amount.amountDecimal].map(sanitizeCsvCell).join(','));
      lines.push(['Summary', '', 'NetProfit', pnl.totals.netProfit.amountDecimal].map(sanitizeCsvCell).join(','));
      return { filename: `profit-and-loss-${pnl.period.from}-to-${pnl.period.to}.csv`, csv: lines.join('\n') };
    }

    if (reportType === 'balance-sheet') {
      const bs = await this.getBalanceSheet(
        organizationId,
        query.legalEntityId,
        query.asOf ?? query.to,
      );
      lines.push(['Section', 'Code', 'Account', 'Balance'].map(sanitizeCsvCell).join(','));
      for (const r of bs.assets.rows) lines.push(['Asset', r.code, r.name, r.balance.amountDecimal].map(sanitizeCsvCell).join(','));
      for (const r of bs.liabilities.rows) lines.push(['Liability', r.code, r.name, r.balance.amountDecimal].map(sanitizeCsvCell).join(','));
      for (const r of bs.equity.rows) lines.push(['Equity', r.code, r.name, r.balance.amountDecimal].map(sanitizeCsvCell).join(','));
      lines.push(['Equity', 'CURR', 'Unclosed Current Period Earnings', bs.equity.unclosedCurrentPeriodEarnings.amountDecimal].map(sanitizeCsvCell).join(','));
      return { filename: `balance-sheet-${bs.asOf}.csv`, csv: lines.join('\n') };
    }

    if (reportType === 'cash-flow') {
      const cf = await this.getCashFlow(organizationId, query.legalEntityId, query.from, query.to);
      lines.push(['Category', 'Code', 'Account', 'NetCashFlow'].map(sanitizeCsvCell).join(','));
      for (const r of cf.operating.lines) lines.push(['Operating', r.code, r.name, r.netCash.amountDecimal].map(sanitizeCsvCell).join(','));
      for (const r of cf.investing.lines) lines.push(['Investing', r.code, r.name, r.netCash.amountDecimal].map(sanitizeCsvCell).join(','));
      for (const r of cf.financing.lines) lines.push(['Financing', r.code, r.name, r.netCash.amountDecimal].map(sanitizeCsvCell).join(','));
      lines.push(['Summary', '', 'ClosingCash', cf.closingCash.amountDecimal].map(sanitizeCsvCell).join(','));
      return { filename: `cash-flow-${cf.period.from}-to-${cf.period.to}.csv`, csv: lines.join('\n') };
    }

    const eq = await this.getOwnerEquity(organizationId, query.legalEntityId, query.from, query.to);
    lines.push(['Item', 'Amount'].map(sanitizeCsvCell).join(','));
    lines.push(['Opening Equity', eq.openingEquity.amountDecimal].map(sanitizeCsvCell).join(','));
    lines.push(['Capital Contributions', eq.capitalContributions.amountDecimal].map(sanitizeCsvCell).join(','));
    lines.push(['Owner Drawings', eq.ownerDrawings.amountDecimal].map(sanitizeCsvCell).join(','));
    lines.push(['Net Profit / (Loss)', eq.netProfitOrLoss.amountDecimal].map(sanitizeCsvCell).join(','));
    lines.push(['Opening Balance Offset Movement', eq.openingBalanceOffsetMovement.amountDecimal].map(sanitizeCsvCell).join(','));
    lines.push(['Closing Equity', eq.closingEquity.amountDecimal].map(sanitizeCsvCell).join(','));
    return { filename: `owner-equity-${eq.period.from}-to-${eq.period.to}.csv`, csv: lines.join('\n') };
  }
}
