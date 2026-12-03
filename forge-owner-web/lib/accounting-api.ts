import { bffRequest, downloadBffFile } from '@/lib/api';
import { LosslessMoneyValue } from '@/lib/money';

export interface AccountGroupDto {
  id: string;
  code: string;
  name: string;
  accountType: string;
  normalBalance: 'DEBIT' | 'CREDIT';
  parentId: string | null;
  displayOrder: number;
}

export interface AccountDto {
  id: string;
  groupId: string;
  parentAccountId: string | null;
  code: string;
  name: string;
  description: string | null;
  accountType: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'INCOME' | 'COGS' | 'EXPENSE';
  subType: string | null;
  normalBalance: 'DEBIT' | 'CREDIT';
  cashFlowCategory: 'OPERATING' | 'INVESTING' | 'FINANCING' | 'NONE';
  isGroup: boolean;
  isSystem: boolean;
  isActive: boolean;
  isCashAccount: boolean;
  isBankAccount: boolean;
  isContra: boolean;
  allowManualPosting: boolean;
  currency: string;
  debitPaiseStr: string;
  creditPaiseStr: string;
  balancePaiseStr: string;
  balance: LosslessMoneyValue;
}

export interface JournalLineDto {
  id: string;
  lineOrder: number;
  accountId: string;
  account: {
    id: string;
    code: string;
    name: string;
    accountType: string;
    normalBalance: string;
  } | null;
  branchId: string | null;
  branch: { id: string; code: string; name: string } | null;
  taxCodeId: string | null;
  taxCode: { id: string; code: string; name: string } | null;
  description: string | null;
  debit: LosslessMoneyValue;
  credit: LosslessMoneyValue;
}

export interface JournalEntryDto {
  id: string;
  organizationId: string;
  legalEntityId: string;
  fiscalPeriodId: string;
  fiscalPeriod: { id: string; code: string; name: string; status: string } | null;
  branchId: string | null;
  entryType: string;
  status: 'DRAFT' | 'REVIEW' | 'APPROVED' | 'POSTED' | 'REJECTED';
  draftNumber: string;
  voucherNumber: string | null;
  postingDate: string;
  description: string;
  referenceNumber: string | null;
  sourceType: string;
  isDemoData: boolean;
  totalDebit: LosslessMoneyValue;
  totalCredit: LosslessMoneyValue;
  currency: string;
  createdByUserId: string;
  approvedByUserId: string | null;
  postedByUserId: string | null;
  postedAt: string | null;
  rejectedReason: string | null;
  reversedBy: { id: string; reversalJournalId: string; reason: string; reversedAt: string } | null;
  reversesEntry: { id: string; originalJournalId: string; reason: string } | null;
  lines: JournalLineDto[];
}

export interface AccountingOverviewDto {
  legalEntityId: string;
  legalEntityName: string;
  currency: string;
  dateRange: { from: string; to: string };
  initialized: boolean;
  accountsCount: number;
  postedJournalsCount: number;
  pendingApprovalsCount: number;
  isDemoDatasetPresent: boolean;
  activePeriod: {
    id: string;
    code: string;
    name: string;
    status: string;
    startDate: string;
    endDate: string;
  } | null;
  simpleCards: {
    cashAndBank: LosslessMoneyValue;
    periodRevenue: LosslessMoneyValue;
    periodExpenses: LosslessMoneyValue;
    netProfit: LosslessMoneyValue;
    accountsReceivable: LosslessMoneyValue;
    accountsPayable: LosslessMoneyValue;
    unearnedRevenue: LosslessMoneyValue;
    outputGstPayable: LosslessMoneyValue;
  };
  health: {
    trialBalanceIsBalanced: boolean;
    trialBalanceVariance: LosslessMoneyValue;
    balanceSheetIsBalanced: boolean;
    balanceSheetVariance: LosslessMoneyValue;
  };
  recentPostedJournals: Array<{
    id: string;
    voucherNumber: string | null;
    postingDate: string;
    description: string;
    entryType: string;
    isDemoData: boolean;
    amount: LosslessMoneyValue;
  }>;
}

export interface FiscalPeriodDto {
  id: string;
  periodNumber: number;
  code: string;
  name: string;
  startDate: string;
  endDate: string;
  status: 'OPEN' | 'SOFT_CLOSED' | 'LOCKED';
  lastReason: string | null;
}

export interface FiscalYearDto {
  id: string;
  code: string;
  name: string;
  startDate: string;
  endDate: string;
  isClosed: boolean;
  closingJournalId: string | null;
  periods: FiscalPeriodDto[];
}

function buildQs(params: Record<string, string | number | boolean | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '' && v !== null) {
      sp.set(k, String(v));
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export const accountingApi = {
  getOverview(
    orgId: string,
    opts?: { legalEntityId?: string; branchId?: string; from?: string; to?: string },
  ) {
    return bffRequest<AccountingOverviewDto>(
      `/owner/organizations/${orgId}/accounting/overview${buildQs(opts ?? {})}`,
    );
  },
  initialize(orgId: string, legalEntityId?: string) {
    return bffRequest<{ legalEntityId: string; accountsSeeded: number }>(
      `/owner/organizations/${orgId}/accounting/initialize`,
      { method: 'POST', body: legalEntityId ? { legalEntityId } : {} },
    );
  },
  seedDemo(orgId: string, legalEntityId?: string) {
    return bffRequest<{ banner: string; entriesCreated: number }>(
      `/owner/organizations/${orgId}/accounting/demo-seed`,
      { method: 'POST', body: legalEntityId ? { legalEntityId } : {} },
    );
  },
  listAccounts(
    orgId: string,
    opts?: { legalEntityId?: string; type?: string; search?: string; includeInactive?: boolean },
  ) {
    return bffRequest<{
      legalEntityId: string;
      currency: string;
      groups: AccountGroupDto[];
      accounts: AccountDto[];
    }>(`/owner/organizations/${orgId}/accounting/accounts${buildQs(opts ?? {})}`);
  },
  createAccount(orgId: string, body: Record<string, unknown>) {
    return bffRequest<AccountDto>(
      `/owner/organizations/${orgId}/accounting/accounts`,
      { method: 'POST', body },
    );
  },
  updateAccount(orgId: string, accountId: string, body: Record<string, unknown>) {
    return bffRequest<AccountDto>(
      `/owner/organizations/${orgId}/accounting/accounts/${accountId}`,
      { method: 'PATCH', body },
    );
  },
  getAccountLedger(
    orgId: string,
    accountId: string,
    opts?: { legalEntityId?: string; from?: string; to?: string; branchId?: string; page?: number; limit?: number },
  ) {
    return bffRequest<{
      account: { id: string; code: string; name: string; accountType: string; normalBalance: string };
      openingBalance: LosslessMoneyValue;
      periodTotalDebit: LosslessMoneyValue;
      periodTotalCredit: LosslessMoneyValue;
      closingBalance: LosslessMoneyValue;
      pagination: { page: number; limit: number; totalRows: number; totalPages: number };
      entries: Array<{
        lineId: string;
        journalId: string;
        voucherNumber: string | null;
        postingDate: string;
        entryType: string;
        description: string;
        referenceNumber: string | null;
        branchName: string | null;
        debit: LosslessMoneyValue;
        credit: LosslessMoneyValue;
        runningBalance: LosslessMoneyValue;
      }>;
    }>(`/owner/organizations/${orgId}/accounting/accounts/${accountId}/ledger${buildQs(opts ?? {})}`);
  },
  listJournals(
    orgId: string,
    opts?: {
      legalEntityId?: string;
      status?: string;
      entryType?: string;
      branchId?: string;
      from?: string;
      to?: string;
      search?: string;
      limit?: number;
      cursor?: string;
    },
  ) {
    return bffRequest<{
      journals: JournalEntryDto[];
      nextCursor: string | null;
    }>(`/owner/organizations/${orgId}/accounting/journals${buildQs(opts ?? {})}`);
  },
  getJournal(orgId: string, journalId: string) {
    return bffRequest<JournalEntryDto>(
      `/owner/organizations/${orgId}/accounting/journals/${journalId}`,
    );
  },
  previewJournal(orgId: string, journalId: string) {
    return bffRequest<{
      journal: JournalEntryDto;
      validation: {
        isBalanced: boolean;
        lineCount: number;
        variance: LosslessMoneyValue;
        periodStatus: string;
        readyToPost: boolean;
        blockers: string[];
      };
    }>(`/owner/organizations/${orgId}/accounting/journals/${journalId}/preview`, {
      method: 'POST',
    });
  },
  createJournal(orgId: string, body: Record<string, unknown>) {
    return bffRequest<JournalEntryDto>(
      `/owner/organizations/${orgId}/accounting/journals`,
      { method: 'POST', body },
    );
  },
  submitReview(orgId: string, journalId: string) {
    return bffRequest<JournalEntryDto>(
      `/owner/organizations/${orgId}/accounting/journals/${journalId}/submit-review`,
      { method: 'POST' },
    );
  },
  approveJournal(orgId: string, journalId: string) {
    return bffRequest<JournalEntryDto>(
      `/owner/organizations/${orgId}/accounting/journals/${journalId}/approve`,
      { method: 'POST' },
    );
  },
  rejectJournal(orgId: string, journalId: string, reason: string) {
    return bffRequest<JournalEntryDto>(
      `/owner/organizations/${orgId}/accounting/journals/${journalId}/reject`,
      { method: 'POST', body: { reason } },
    );
  },
  postJournal(orgId: string, journalId: string) {
    return bffRequest<JournalEntryDto>(
      `/owner/organizations/${orgId}/accounting/journals/${journalId}/post`,
      { method: 'POST' },
    );
  },
  reverseJournal(orgId: string, journalId: string, reversalDate: string, reason: string) {
    return bffRequest<{ reversalJournal: JournalEntryDto }>(
      `/owner/organizations/${orgId}/accounting/journals/${journalId}/reverse`,
      { method: 'POST', body: { reversalDate, reason } },
    );
  },
  listReversals(orgId: string, legalEntityId?: string) {
    return bffRequest<{
      reversals: Array<{
        id: string;
        reason: string;
        reversedByUserId: string;
        reversedAt: string;
        originalJournal: { id: string; voucherNumber: string | null; postingDate: string; description: string; amount: LosslessMoneyValue };
        reversalJournal: { id: string; voucherNumber: string | null; postingDate: string; description: string; amount: LosslessMoneyValue };
      }>;
    }>(`/owner/organizations/${orgId}/accounting/reversals${buildQs({ legalEntityId })}`);
  },
  listFiscalYears(orgId: string, legalEntityId?: string) {
    return bffRequest<{ fiscalYears: FiscalYearDto[] }>(
      `/owner/organizations/${orgId}/accounting/fiscal-years${buildQs({ legalEntityId })}`,
    );
  },
  createFiscalYear(orgId: string, body: Record<string, unknown>) {
    return bffRequest<FiscalYearDto>(
      `/owner/organizations/${orgId}/accounting/fiscal-years`,
      { method: 'POST', body },
    );
  },
  softClosePeriod(orgId: string, periodId: string) {
    return bffRequest<FiscalPeriodDto>(
      `/owner/organizations/${orgId}/accounting/fiscal-periods/${periodId}/soft-close`,
      { method: 'POST' },
    );
  },
  lockPeriod(orgId: string, periodId: string) {
    return bffRequest<FiscalPeriodDto>(
      `/owner/organizations/${orgId}/accounting/fiscal-periods/${periodId}/lock`,
      { method: 'POST' },
    );
  },
  reopenPeriod(orgId: string, periodId: string, reason: string) {
    return bffRequest<FiscalPeriodDto>(
      `/owner/organizations/${orgId}/accounting/fiscal-periods/${periodId}/reopen`,
      { method: 'POST', body: { reason } },
    );
  },
  closeFiscalYear(orgId: string, fiscalYearId: string) {
    return bffRequest<{ closingJournalId: string | null; closingVoucherNumber: string | null }>(
      `/owner/organizations/${orgId}/accounting/fiscal-years/${fiscalYearId}/close`,
      { method: 'POST' },
    );
  },
  listOpeningBalances(orgId: string, legalEntityId?: string) {
    return bffRequest<{
      openingOffsetBalance: LosslessMoneyValue;
      hasResidualOpeningOffsetWarning: boolean;
      batches: Array<{
        id: string;
        asOfDate: string;
        status: string;
        notes: string | null;
        totalDebit: LosslessMoneyValue;
        totalCredit: LosslessMoneyValue;
        journalEntry: { id: string; voucherNumber: string | null; status: string } | null;
        lines: Array<{ accountCode: string; accountName: string; debitPaiseStr: string; creditPaiseStr: string }>;
      }>;
    }>(`/owner/organizations/${orgId}/accounting/opening-balances${buildQs({ legalEntityId })}`);
  },
  postOpeningBalances(orgId: string, body: Record<string, unknown>) {
    return bffRequest<{ batchId: string; postedJournal: JournalEntryDto | null; hasOffsetLine: boolean }>(
      `/owner/organizations/${orgId}/accounting/opening-balances`,
      { method: 'POST', body },
    );
  },
  getSettingsAndMetadata(orgId: string, legalEntityId?: string) {
    return bffRequest<{
      legalEntityId: string;
      settings: {
        id: string;
        requireJournalApproval: boolean;
        preventSelfApproval: boolean;
        allowSoftCloseOverride: boolean;
        isDemoDatasetPresent: boolean;
      } | null;
      taxCodes: Array<{
        id: string;
        code: string;
        name: string;
        taxMode: string;
        rateBps: number;
        cgstRateBps: number;
        sgstRateBps: number;
        igstRateBps: number;
        isActive: boolean;
      }>;
      postingRules: Array<{
        id: string;
        ruleCode: string;
        name: string;
        description: string;
        modulePhase: number;
        triggerEvent: string;
        debitAccountCode: string;
        creditAccountCode: string;
      }>;
    }>(`/owner/organizations/${orgId}/accounting/settings${buildQs({ legalEntityId })}`);
  },
  updateSettings(orgId: string, body: Record<string, unknown>) {
    return bffRequest(`/owner/organizations/${orgId}/accounting/settings`, {
      method: 'PATCH',
      body,
    });
  },
  createTaxCode(orgId: string, body: Record<string, unknown>) {
    return bffRequest(`/owner/organizations/${orgId}/accounting/tax-codes`, {
      method: 'POST',
      body,
    });
  },
  getTrialBalance(
    orgId: string,
    opts?: { legalEntityId?: string; from?: string; to?: string; asOf?: string; includeZero?: boolean },
  ) {
    return bffRequest<{
      from: string | null;
      to: string;
      currency: string;
      rows: Array<{
        accountId: string;
        code: string;
        name: string;
        accountType: string;
        openingDebit: LosslessMoneyValue;
        openingCredit: LosslessMoneyValue;
        periodDebit: LosslessMoneyValue;
        periodCredit: LosslessMoneyValue;
        closingDebit: LosslessMoneyValue;
        closingCredit: LosslessMoneyValue;
      }>;
      totals: {
        openingDebit: LosslessMoneyValue;
        openingCredit: LosslessMoneyValue;
        periodDebit: LosslessMoneyValue;
        periodCredit: LosslessMoneyValue;
        closingDebit: LosslessMoneyValue;
        closingCredit: LosslessMoneyValue;
      };
      difference: LosslessMoneyValue;
      isBalanced: boolean;
    }>(`/owner/organizations/${orgId}/accounting/reports/trial-balance${buildQs(opts ?? {})}`);
  },
  getProfitAndLoss(
    orgId: string,
    opts?: {
      legalEntityId?: string;
      from?: string;
      to?: string;
      branchId?: string;
      compareFrom?: string;
      compareTo?: string;
      monthlyBreakdown?: boolean;
    },
  ) {
    return bffRequest<{
      period: { from: string; to: string };
      currency: string;
      sections: {
        income: Array<{ accountId: string; code: string; name: string; amount: LosslessMoneyValue }>;
        cogs: Array<{ accountId: string; code: string; name: string; amount: LosslessMoneyValue }>;
        operatingExpenses: Array<{ accountId: string; code: string; name: string; amount: LosslessMoneyValue }>;
        financeAndDepreciation: Array<{ accountId: string; code: string; name: string; amount: LosslessMoneyValue }>;
      };
      totals: {
        totalIncome: LosslessMoneyValue;
        totalCogs: LosslessMoneyValue;
        grossProfit: LosslessMoneyValue;
        totalOperatingExpenses: LosslessMoneyValue;
        operatingEbitda: LosslessMoneyValue;
        totalFinanceAndDepreciation: LosslessMoneyValue;
        totalAllExpenses: LosslessMoneyValue;
        netProfit: LosslessMoneyValue;
      };
      margins: {
        grossMarginPct: string | null;
        ebitdaMarginPct: string | null;
        netMarginPct: string | null;
      };
      comparison: {
        from: string;
        to: string;
        totalIncome: LosslessMoneyValue;
        netProfit: LosslessMoneyValue;
        variances: { incomeVariancePct: string | null; grossProfitVariancePct: string | null; netProfitVariancePct: string | null };
      } | null;
      monthlyBreakdown: Array<{
        month: string;
        income: LosslessMoneyValue;
        cogs: LosslessMoneyValue;
        expenses: LosslessMoneyValue;
        netProfit: LosslessMoneyValue;
      }>;
    }>(`/owner/organizations/${orgId}/accounting/reports/profit-and-loss${buildQs(opts ?? {})}`);
  },
  getBalanceSheet(orgId: string, opts?: { legalEntityId?: string; asOf?: string }) {
    return bffRequest<{
      asOf: string;
      currency: string;
      currentEarningsPolicy: string;
      assets: {
        rows: Array<{ accountId: string; code: string; name: string; isContra: boolean; balance: LosslessMoneyValue }>;
        total: LosslessMoneyValue;
      };
      liabilities: {
        rows: Array<{ accountId: string; code: string; name: string; balance: LosslessMoneyValue }>;
        total: LosslessMoneyValue;
      };
      equity: {
        rows: Array<{ accountId: string; code: string; name: string; isContra: boolean; balance: LosslessMoneyValue }>;
        totalAccountEquity: LosslessMoneyValue;
        unclosedCurrentPeriodEarnings: LosslessMoneyValue;
        genuineOwnerEquity: LosslessMoneyValue;
        unreconciledMigrationOffset: LosslessMoneyValue;
        hasUnreconciledOffset: boolean;
        total: LosslessMoneyValue;
      };
      totalLiabilitiesAndEquity: LosslessMoneyValue;
      reconciliationDifference: LosslessMoneyValue;
      isBalanced: boolean;
    }>(`/owner/organizations/${orgId}/accounting/reports/balance-sheet${buildQs(opts ?? {})}`);
  },
  getCashFlow(orgId: string, opts?: { legalEntityId?: string; from?: string; to?: string }) {
    return bffRequest<{
      period: { from: string; to: string };
      currency: string;
      openingCash: LosslessMoneyValue;
      operating: { lines: Array<{ code: string; name: string; netCash: LosslessMoneyValue }>; total: LosslessMoneyValue };
      investing: { lines: Array<{ code: string; name: string; netCash: LosslessMoneyValue }>; total: LosslessMoneyValue };
      financing: { lines: Array<{ code: string; name: string; netCash: LosslessMoneyValue }>; total: LosslessMoneyValue };
      unclassified: { lines: Array<{ code: string; name: string; netCash: LosslessMoneyValue }>; total: LosslessMoneyValue };
      hasUnclassifiedCashLines: boolean;
      internalTransfersExcludedFromNetCash: Array<{
        journalId: string;
        voucherNumber: string | null;
        postingDate: string;
        description: string;
        amount: LosslessMoneyValue;
      }>;
      netCashChange: LosslessMoneyValue;
      closingCash: LosslessMoneyValue;
      isReconciled: boolean;
    }>(`/owner/organizations/${orgId}/accounting/reports/cash-flow${buildQs(opts ?? {})}`);
  },
  getOwnerEquity(orgId: string, opts?: { legalEntityId?: string; from?: string; to?: string }) {
    return bffRequest<{
      period: { from: string; to: string };
      openingEquity: LosslessMoneyValue;
      capitalContributions: LosslessMoneyValue;
      ownerDrawings: LosslessMoneyValue;
      netProfitOrLoss: LosslessMoneyValue;
      openingBalanceOffsetMovement: LosslessMoneyValue;
      otherEquityAdjustments: LosslessMoneyValue;
      closingEquity: LosslessMoneyValue;
      balanceSheetEquityAsOfTo: LosslessMoneyValue;
      reconciliationDifference: LosslessMoneyValue;
      isReconciled: boolean;
    }>(`/owner/organizations/${orgId}/accounting/reports/owner-equity${buildQs(opts ?? {})}`);
  },
  exportCsv(
    orgId: string,
    reportType: string,
    opts?: { legalEntityId?: string; accountId?: string; from?: string; to?: string; asOf?: string; branchId?: string },
  ) {
    return downloadBffFile(
      `/owner/organizations/${orgId}/accounting/reports/export/${reportType}${buildQs(opts ?? {})}`,
      `${reportType}.csv`,
    );
  },
};
