'use client';

import { ApiClientError, bffRequest, downloadBffFile } from './api';
import { MoneyValue } from './money';

export interface BankAccountProfileDto {
  id: string;
  legalEntityId: string;
  branchId: string | null;
  branch?: { id: string; code: string; name: string } | null;
  accountId: string;
  glAccountCode: string;
  glAccountName: string;
  name: string;
  bankName: string | null;
  maskedAccountNumber: string | null;
  ifscCode: string | null;
  upiId: string | null;
  upiPayeeName: string | null;
  kind:
    | 'CURRENT'
    | 'SAVINGS'
    | 'CASH_COUNTER'
    | 'PETTY_CASH'
    | 'UPI_CLEARING'
    | 'CARD_CLEARING'
    | 'GATEWAY_CLEARING';
  isActive: boolean;
  isDefaultForReceipts: boolean;
  lastReconciledDate: string | null;
  lastReconciledBalance: MoneyValue | null;
  glBalance: MoneyValue;
  totalStatementLines: number;
  matchedStatementLines: number;
  unmatchedStatementLines: number;
}

export interface BankAccountsResponse {
  legalEntityId: string;
  consolidatedLiquidBalance: MoneyValue;
  accounts: BankAccountProfileDto[];
}

export interface CashTransferDto {
  id: string;
  transferNumber: string;
  transferDate: string;
  amount: MoneyValue;
  fromAccountId: string;
  fromAccountName: string;
  fromGlCode: string;
  toAccountId: string;
  toAccountName: string;
  toGlCode: string;
  referenceNumber: string | null;
  notes: string | null;
  status: string;
  journalEntryId: string | null;
  voucherNumber: string | null;
}

export interface LedgerTransactionRowDto {
  journalLineId: string;
  journalEntryId: string;
  voucherNumber: string | null;
  postingDate: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  branch: { id: string; code: string; name: string } | null;
  direction: 'MONEY_IN' | 'MONEY_OUT' | 'TRANSFER';
  side: string;
  sourceType: string;
  sourceDocumentId: string | null;
  description: string;
  entryDescription: string;
  referenceNumber: string | null;
  amount: MoneyValue;
  signedAmount: MoneyValue;
  reconciledAmount: MoneyValue;
  isReconciled: boolean;
}

export interface TransactionsResponse {
  legalEntityId: string;
  total: number;
  limit: number;
  offset: number;
  summary: {
    totalMoneyIn: MoneyValue;
    totalMoneyOut: MoneyValue;
    netLiquidMovement: MoneyValue;
  };
  transactions: LedgerTransactionRowDto[];
}

export interface ReconWorkspaceResponse {
  account: {
    id: string;
    name: string;
    glAccountCode: string;
    glBalance: MoneyValue;
    lastReconciledDate: string | null;
    lastReconciledBalance: MoneyValue | null;
  };
  statementLines: Array<{
    id: string;
    txnDate: string;
    description: string;
    referenceNumber: string | null;
    direction: 'INFLOW' | 'OUTFLOW';
    amount: MoneyValue;
    matched: MoneyValue;
    remaining: MoneyValue;
    status: 'MATCHED' | 'PARTIAL' | 'UNMATCHED';
  }>;
  journalLines: Array<{
    id: string;
    journalEntryId: string;
    voucherNumber: string | null;
    postingDate: string;
    description: string;
    referenceNumber: string | null;
    sourceType: string;
    direction: 'INFLOW' | 'OUTFLOW';
    amount: MoneyValue;
    matched: MoneyValue;
    remaining: MoneyValue;
    status: 'MATCHED' | 'PARTIAL' | 'UNMATCHED';
  }>;
  suggestions: Array<{
    statementLineId: string;
    journalLineId: string;
    suggestedAmount: MoneyValue;
    confidence: 'HIGH' | 'MEDIUM';
    reason: string;
  }>;
  activeMatches: Array<{
    id: string;
    statementLineId: string;
    journalLineId: string;
    voucherNumber: string | null;
    statementDate: string;
    statementDescription: string;
    matchType: string;
    matchReason: string | null;
    matchedAmount: MoneyValue;
    matchedAt: string;
  }>;
  reconciliationHistory: Array<{
    id: string;
    statementStartDate: string;
    statementEndDate: string;
    statementClosingBalance: MoneyValue;
    ledgerClosingBalance: MoneyValue;
    difference: MoneyValue;
    status: string;
    finalizedAt: string | null;
  }>;
}

export interface DebtOverviewResponse {
  legalEntityId: string;
  asOfDate: string;
  branchId: string | null;
  receivables: {
    totalOutstanding: MoneyValue;
    overdueTotal: MoneyValue;
    openCount: number;
    aging: Record<string, MoneyValue>;
  };
  payables: {
    totalOutstanding: MoneyValue;
    overdueTotal: MoneyValue;
    openCount: number;
    aging: Record<string, MoneyValue>;
  };
  loans: {
    totalOutstandingPrincipal: MoneyValue;
    activeLoanCount: number;
  };
  customerAdvanceCredits2120: MoneyValue;
  netReceivableMinusDebtPosition: MoneyValue;
  controlReconciliation: {
    accountsReceivable1100: {
      subledgerTotal: MoneyValue;
      glBalance: MoneyValue;
      difference: MoneyValue;
      isReconciled: boolean;
    };
    accountsPayable2010: {
      subledgerTotal: MoneyValue;
      glBalance: MoneyValue;
      difference: MoneyValue;
      isReconciled: boolean;
    };
    loansPayable2510: {
      subledgerTotal: MoneyValue;
      glBalance: MoneyValue;
      difference: MoneyValue;
      isReconciled: boolean;
    };
  };
}

export interface ReceivableItemDto {
  invoiceId: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  daysOverdue: number;
  agingBucket: string;
  paymentStatus: string;
  customer: {
    id: string;
    customerCode: string;
    fullName: string;
    phone: string | null;
    preferredContact: string;
  };
  branch: { id: string; code: string; name: string };
  grandTotal: MoneyValue;
  paidAsOf: MoneyValue;
  creditedAsOf: MoneyValue;
  outstanding: MoneyValue;
  nextCommitment: {
    promisedDate: string;
    promisedAmount: MoneyValue;
    note: string;
  } | null;
}

export interface PayableItemDto {
  id: string;
  documentNumber: string;
  vendorName: string;
  vendorType: string;
  branch: { id: string; code: string; name: string };
  issueDate: string;
  dueDate: string;
  daysOverdue: number;
  agingBucket: string;
  status: string;
  total: MoneyValue;
  paidAsOf: MoneyValue;
  outstanding: MoneyValue;
  expenseId: string | null;
  attachmentId: string | null;
}

export interface LoanDto {
  id: string;
  loanNumber: string;
  lenderName: string;
  purpose: string | null;
  method: 'FIXED_FLAT' | 'REDUCING_BALANCE' | 'MANUAL';
  repaymentFrequency: string;
  interestRateBps: number;
  interestRatePct: string;
  termMonths: number;
  startDate: string;
  principal: MoneyValue;
  principalPaid: MoneyValue;
  interestPaid: MoneyValue;
  outstandingPrincipal: MoneyValue;
  status: 'ACTIVE' | 'CLOSED' | 'DEFAULTED';
  disbursementJournalId: string | null;
  disbursementAccount: { id: string; name: string };
  installments: Array<{
    id: string;
    installmentNumber: number;
    dueDate: string;
    principalDue: MoneyValue;
    interestDue: MoneyValue;
    totalDue: MoneyValue;
    principalPaid: MoneyValue;
    interestPaid: MoneyValue;
    status: string;
  }>;
  repayments?: Array<{
    id: string;
    repaymentNumber: string;
    paymentDate: string;
    principal: MoneyValue;
    interest: MoneyValue;
    fees: MoneyValue;
    total: MoneyValue;
    method: string;
    referenceNumber: string | null;
  }>;
}

export interface ExpenseCategoryDto {
  id: string;
  code: string;
  name: string;
  classification: string;
  isFixed: boolean;
  defaultAccount: { id: string; code: string; name: string; accountType: string };
}

export interface ExpenseDto {
  id: string;
  draftNumber: string;
  expenseNumber: string | null;
  status: string;
  isPaid: boolean;
  paymentMethod: string | null;
  payeeName: string;
  description: string;
  expenseDate: string;
  postingDate: string;
  dueDate: string | null;
  subtotal: MoneyValue;
  tax: MoneyValue;
  totalAmount: MoneyValue;
  journalEntryId: string | null;
  rejectedReason: string | null;
  category: { id: string; code: string; name: string; classification: string };
  account: { id: string; code: string; name: string };
  branch: { id: string; code: string; name: string };
  financialAccount: { id: string; name: string } | null;
  payableDocument: {
    id: string;
    documentNumber: string;
    status: string;
    paid: MoneyValue;
    outstanding: MoneyValue;
  } | null;
  attachment: { id: string; originalFileName: string; mimeType: string; sizeBytes: number } | null;
}

export interface BudgetDto {
  id: string;
  name: string;
  periodType: string;
  status: 'ACTIVE' | 'ARCHIVED';
  branch: { id: string; code: string; name: string } | null;
  startDate: string;
  endDate: string;
  notes: string | null;
  archivedAt: string | null;
  totalBudget: MoneyValue;
  totalActual: MoneyValue;
  totalVariance: MoneyValue;
  utilizationPct: string | null;
  overBudget: boolean;
  lines: Array<{
    id: string;
    category: { id: string; code: string; name: string } | null;
    account: { id: string; code: string; name: string } | null;
    branch: { id: string; code: string; name: string } | null;
    budgetAmount: MoneyValue;
    actualAmount: MoneyValue;
    varianceAmount: MoneyValue;
    utilizationPct: string | null;
    overBudget: boolean;
  }>;
}

export interface ProfitTrackerResponse {
  legalEntityId: string;
  period: { from: string; to: string };
  recognizedRevenue: MoneyValue;
  cogs: MoneyValue;
  grossProfit: MoneyValue;
  grossMarginPct: string | null;
  operatingExpenses: MoneyValue;
  ebitda: MoneyValue;
  interestAndDepreciation: MoneyValue;
  netProfit: MoneyValue;
  netMarginPct: string | null;
  priorComparison: {
    from: string;
    to: string;
    recognizedRevenue: MoneyValue;
    netProfit: MoneyValue;
    revenueVariancePct: string | null;
    netProfitVariancePct: string | null;
  } | null;
  nonProfitBalanceSheetContext: {
    unearnedDeferredRevenue: MoneyValue;
    outstandingLoanLiability: MoneyValue;
    periodReceiptsIntoLiquid: MoneyValue;
    explanation: string;
  };
  monthlySeries: Array<{
    month: string;
    recognizedRevenue: MoneyValue;
    cogs: MoneyValue;
    expenses: MoneyValue;
    netProfit: MoneyValue;
    netMarginPct: string | null;
  }>;
  branchComparison: Array<{
    branchId: string;
    branchCode: string;
    branchName: string;
    recognizedRevenue: MoneyValue;
    netProfit: MoneyValue;
    netMarginPct: string | null;
  }>;
}

export interface CustomerListItemDto {
  id: string;
  customerCode: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  joiningDate: string;
  status: 'ACTIVE' | 'ARCHIVED';
  preferredContact: string;
  communicationConsent: boolean;
  homeBranch: { id: string; code: string; name: string } | null;
  linkedUserId: string | null;
  outstandingBalance: MoneyValue;
  unallocatedAdvance: MoneyValue;
  latestMembership: {
    id: string;
    contractNumber: string;
    planName: string;
    status: string;
    startDate: string;
    endDate: string;
  } | null;
}

export interface InvoiceDto {
  id: string;
  draftNumber: string;
  invoiceNumber: string | null;
  invoiceType: string;
  status: 'DRAFT' | 'APPROVED' | 'POSTED' | 'CANCELLED';
  paymentStatus: 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'VOID';
  issueDate: string;
  dueDate: string;
  subtotal: MoneyValue;
  discount: MoneyValue;
  taxTotal: MoneyValue;
  grandTotal: MoneyValue;
  paid: MoneyValue;
  credited: MoneyValue;
  outstanding: MoneyValue;
  upiUriSnapshot: string | null;
  journalEntryId: string | null;
  customer: { id: string; customerCode: string; fullName: string; phone: string | null };
  branch: { id: string; code: string; name: string };
  lines: Array<{
    id: string;
    lineOrder: number;
    description: string;
    deferRevenue: boolean;
    deferralMonths: number | null;
    quantity: string;
    unitPrice: MoneyValue;
    discount: MoneyValue;
    taxMode: string;
    taxableBase: MoneyValue;
    tax: MoneyValue;
    lineTotal: MoneyValue;
    account: { id: string; code: string; name: string };
  }>;
}

export interface PaymentDto {
  id: string;
  paymentNumber: string | null;
  status: string;
  paymentMethod: string;
  paymentDate: string;
  amount: MoneyValue;
  allocated: MoneyValue;
  refunded: MoneyValue;
  unallocatedAdvance: MoneyValue;
  transactionReference: string | null;
  verificationStatus: string;
  customer: { id: string; customerCode: string; fullName: string; phone: string | null };
  branch: { id: string; code: string; name: string };
  financialAccount: { id: string; name: string };
  receipt: { id: string; receiptNumber: string; issuedDate: string } | null;
  allocations: Array<{ id: string; invoiceId: string; invoiceNumber: string; amount: MoneyValue }>;
}

function buildQs(params: Record<string, string | boolean | number | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      sp.set(k, String(v));
    }
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export async function uploadFinanceAttachment(
  orgId: string,
  file: File,
  legalEntityId?: string,
): Promise<{
  id: string;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hex: string;
  draftSuggestion: Record<string, unknown>;
}> {
  const form = new FormData();
  form.append('file', file);
  const qs = buildQs({ legalEntityId });
  const res = await fetch(
    `/api/proxy/owner/organizations/${orgId}/finance/attachments${qs}`,
    {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'X-Forge-CSRF': '1',
      },
      body: form,
      cache: 'no-store',
    },
  );
  const text = await res.text();
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    parsed = null;
  }
  if (!res.ok) {
    const rawMsg = parsed?.message;
    const msg = Array.isArray(rawMsg)
      ? String(rawMsg[0])
      : typeof rawMsg === 'string'
        ? rawMsg
        : `Upload failed (${res.status})`;
    throw new ApiClientError(res.status, msg);
  }
  return parsed as unknown as {
    id: string;
    originalFileName: string;
    mimeType: string;
    sizeBytes: number;
    sha256Hex: string;
    draftSuggestion: Record<string, unknown>;
  };
}

export const financeApi = {
  // Banking & Transactions
  listBankAccounts(orgId: string, legalEntityId?: string, branchId?: string) {
    return bffRequest<BankAccountsResponse>(
      `/owner/organizations/${orgId}/finance/banking/accounts${buildQs({ legalEntityId, branchId })}`,
    );
  },
  createBankAccount(orgId: string, body: Record<string, unknown>) {
    return bffRequest<BankAccountProfileDto>(
      `/owner/organizations/${orgId}/finance/banking/accounts`,
      { method: 'POST', body },
    );
  },
  updateBankAccount(orgId: string, accountId: string, body: Record<string, unknown>) {
    return bffRequest<BankAccountProfileDto>(
      `/owner/organizations/${orgId}/finance/banking/accounts/${accountId}`,
      { method: 'PATCH', body },
    );
  },
  listTransfers(orgId: string, legalEntityId?: string) {
    return bffRequest<CashTransferDto[]>(
      `/owner/organizations/${orgId}/finance/banking/transfers${buildQs({ legalEntityId })}`,
    );
  },
  createTransfer(orgId: string, body: Record<string, unknown>) {
    return bffRequest<{ idempotentReplay: boolean; affectsProfitAndLoss: boolean; transfer: CashTransferDto }>(
      `/owner/organizations/${orgId}/finance/banking/transfers`,
      { method: 'POST', body },
    );
  },
  recordCashEvent(orgId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/finance/banking/cash-events`,
      { method: 'POST', body },
    );
  },
  listTransactions(
    orgId: string,
    params: {
      legalEntityId?: string;
      financialAccountId?: string;
      branchId?: string;
      direction?: string;
      from?: string;
      to?: string;
      q?: string;
      limit?: number;
      offset?: number;
    },
  ) {
    return bffRequest<TransactionsResponse>(
      `/owner/organizations/${orgId}/finance/transactions${buildQs(params)}`,
    );
  },
  exportTransactionsCsv(orgId: string, params: Record<string, string | undefined>) {
    return downloadBffFile(
      `/owner/organizations/${orgId}/finance/transactions/export.csv${buildQs(params)}`,
      'forge-finance-transactions.csv',
    );
  },
  importStatementCsv(orgId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/finance/banking/statements/import`,
      { method: 'POST', body },
    );
  },
  getReconWorkspace(
    orgId: string,
    financialAccountId: string,
    legalEntityId?: string,
    from?: string,
    to?: string,
  ) {
    return bffRequest<ReconWorkspaceResponse>(
      `/owner/organizations/${orgId}/finance/banking/reconciliation/workspace${buildQs({ financialAccountId, legalEntityId, from, to })}`,
    );
  },
  createReconMatch(orgId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/finance/banking/reconciliation/match`,
      { method: 'POST', body },
    );
  },
  unmatchReconMatch(orgId: string, matchId: string, reason: string) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/finance/banking/reconciliation/matches/${matchId}/unmatch`,
      { method: 'POST', body: { reason } },
    );
  },
  finalizeRecon(orgId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/finance/banking/reconciliation/finalize`,
      { method: 'POST', body },
    );
  },

  // Debt, Payables, Loans
  getDebtOverview(orgId: string, params: { legalEntityId?: string; asOf?: string; branchId?: string }) {
    return bffRequest<DebtOverviewResponse>(
      `/owner/organizations/${orgId}/finance/debt/overview${buildQs(params)}`,
    );
  },
  listReceivables(orgId: string, params: { legalEntityId?: string; asOf?: string; branchId?: string; overdueOnly?: boolean }) {
    return bffRequest<{ items: ReceivableItemDto[]; totalOutstanding: MoneyValue; overdueTotal: MoneyValue; aging: Record<string, MoneyValue> }>(
      `/owner/organizations/${orgId}/finance/debt/receivables${buildQs(params)}`,
    );
  },
  listPayables(orgId: string, params: { legalEntityId?: string; asOf?: string; branchId?: string; status?: string }) {
    return bffRequest<{ items: PayableItemDto[]; totalOutstanding: MoneyValue; overdueTotal: MoneyValue; aging: Record<string, MoneyValue> }>(
      `/owner/organizations/${orgId}/finance/debt/payables${buildQs(params)}`,
    );
  },
  settlePayable(orgId: string, payableId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/finance/debt/payables/${payableId}/settle`,
      { method: 'POST', body },
    );
  },
  listLoans(orgId: string, legalEntityId?: string, asOf?: string) {
    return bffRequest<{ items: LoanDto[]; totalOutstandingPrincipal: MoneyValue }>(
      `/owner/organizations/${orgId}/finance/loans${buildQs({ legalEntityId, asOf })}`,
    );
  },
  createLoan(orgId: string, body: Record<string, unknown>) {
    return bffRequest<{ loan: LoanDto }>(
      `/owner/organizations/${orgId}/finance/loans`,
      { method: 'POST', body },
    );
  },
  getLoan(orgId: string, loanId: string) {
    return bffRequest<LoanDto>(`/owner/organizations/${orgId}/finance/loans/${loanId}`);
  },
  recordLoanRepayment(orgId: string, loanId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/finance/loans/${loanId}/repayments`,
      { method: 'POST', body },
    );
  },

  // Expenses, Recurring, Suppliers, Budgets, Profit Tracker
  listExpenseCategories(orgId: string, legalEntityId?: string) {
    return bffRequest<ExpenseCategoryDto[]>(
      `/owner/organizations/${orgId}/finance/expenses/categories${buildQs({ legalEntityId })}`,
    );
  },
  listSuppliers(orgId: string, legalEntityId?: string) {
    return bffRequest<Array<{ id: string; name: string; category: string; phone: string | null; email: string | null }>>(
      `/owner/organizations/${orgId}/finance/suppliers${buildQs({ legalEntityId })}`,
    );
  },
  createSupplier(orgId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/finance/suppliers`,
      { method: 'POST', body },
    );
  },
  listExpenses(orgId: string, params: { legalEntityId?: string; branchId?: string; status?: string; q?: string }) {
    return bffRequest<{ expenses: ExpenseDto[] }>(
      `/owner/organizations/${orgId}/finance/expenses${buildQs(params)}`,
    );
  },
  createExpense(orgId: string, body: Record<string, unknown>) {
    return bffRequest<{ expense: ExpenseDto }>(
      `/owner/organizations/${orgId}/finance/expenses`,
      { method: 'POST', body },
    );
  },
  submitExpense(orgId: string, expenseId: string) {
    return bffRequest<ExpenseDto>(
      `/owner/organizations/${orgId}/finance/expenses/${expenseId}/submit`,
      { method: 'POST' },
    );
  },
  postExpense(orgId: string, expenseId: string) {
    return bffRequest<ExpenseDto>(
      `/owner/organizations/${orgId}/finance/expenses/${expenseId}/post`,
      { method: 'POST' },
    );
  },
  rejectExpense(orgId: string, expenseId: string, reason: string) {
    return bffRequest<ExpenseDto>(
      `/owner/organizations/${orgId}/finance/expenses/${expenseId}/reject`,
      { method: 'POST', body: { reason } },
    );
  },
  reverseExpense(orgId: string, expenseId: string, reversalDate: string, reason: string) {
    return bffRequest<ExpenseDto>(
      `/owner/organizations/${orgId}/finance/expenses/${expenseId}/reverse`,
      { method: 'POST', body: { reversalDate, reason } },
    );
  },
  listRecurringTemplates(orgId: string, legalEntityId?: string) {
    return bffRequest<Array<Record<string, unknown>>>(
      `/owner/organizations/${orgId}/finance/expenses/recurring${buildQs({ legalEntityId })}`,
    );
  },
  createRecurringTemplate(orgId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/finance/expenses/recurring`,
      { method: 'POST', body },
    );
  },
  generateRecurringDraft(orgId: string, templateId: string) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/finance/expenses/recurring/${templateId}/generate-draft`,
      { method: 'POST' },
    );
  },
  listBudgets(orgId: string, legalEntityId?: string, status?: string) {
    return bffRequest<{ budgets: BudgetDto[] }>(
      `/owner/organizations/${orgId}/finance/budgets${buildQs({ legalEntityId, status })}`,
    );
  },
  createBudget(orgId: string, body: Record<string, unknown>) {
    return bffRequest<BudgetDto>(
      `/owner/organizations/${orgId}/finance/budgets`,
      { method: 'POST', body },
    );
  },
  updateBudget(orgId: string, budgetId: string, body: Record<string, unknown>) {
    return bffRequest<BudgetDto>(
      `/owner/organizations/${orgId}/finance/budgets/${budgetId}`,
      { method: 'PATCH', body },
    );
  },
  archiveBudget(orgId: string, budgetId: string, reason?: string) {
    return bffRequest<BudgetDto>(
      `/owner/organizations/${orgId}/finance/budgets/${budgetId}/archive`,
      { method: 'POST', body: reason ? { reason } : {} },
    );
  },
  getProfitTracker(
    orgId: string,
    params: {
      legalEntityId?: string;
      branchId?: string;
      from?: string;
      to?: string;
      compareFrom?: string;
      compareTo?: string;
    },
  ) {
    return bffRequest<ProfitTrackerResponse>(
      `/owner/organizations/${orgId}/finance/performance/profit-tracker${buildQs(params)}`,
    );
  },

  // Clients & Plans
  checkDuplicatePhone(orgId: string, phone: string) {
    return bffRequest<Array<{ id: string; customerCode: string; fullName: string; phone: string | null }>>(
      `/owner/organizations/${orgId}/finance/customers/check-duplicate-phone${buildQs({ phone })}`,
    );
  },
  listCustomers(orgId: string, params: { branchId?: string; q?: string }) {
    return bffRequest<CustomerListItemDto[]>(
      `/owner/organizations/${orgId}/finance/customers${buildQs(params)}`,
    );
  },
  createCustomer(orgId: string, body: Record<string, unknown>) {
    return bffRequest<{ customer: CustomerListItemDto; duplicatePhoneWarnings: Array<Record<string, unknown>> }>(
      `/owner/organizations/${orgId}/finance/customers`,
      { method: 'POST', body },
    );
  },
  getCustomer360(orgId: string, customerId: string) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/finance/customers/${customerId}/360`,
    );
  },
  addCommitment(orgId: string, customerId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/finance/customers/${customerId}/commitments`,
      { method: 'POST', body },
    );
  },
  listPlans(orgId: string, legalEntityId?: string) {
    return bffRequest<Array<Record<string, unknown>>>(
      `/owner/organizations/${orgId}/finance/membership-plans${buildQs({ legalEntityId })}`,
    );
  },
  createPlan(orgId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/finance/membership-plans`,
      { method: 'POST', body },
    );
  },
  listContracts(orgId: string, params: { legalEntityId?: string; branchId?: string }) {
    return bffRequest<Array<Record<string, unknown>>>(
      `/owner/organizations/${orgId}/finance/membership-contracts${buildQs(params)}`,
    );
  },
  createContract(orgId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/finance/membership-contracts`,
      { method: 'POST', body },
    );
  },

  // Invoices, Payments, Rev Rec, CN, Refunds, PDF, UPI QR
  listInvoices(orgId: string, params: { legalEntityId?: string; branchId?: string; status?: string; paymentStatus?: string; q?: string }) {
    return bffRequest<{ invoices: InvoiceDto[] }>(
      `/owner/organizations/${orgId}/finance/invoices${buildQs(params)}`,
    );
  },
  createInvoice(orgId: string, body: Record<string, unknown>) {
    return bffRequest<{ invoice: InvoiceDto }>(
      `/owner/organizations/${orgId}/finance/invoices`,
      { method: 'POST', body },
    );
  },
  getInvoice(orgId: string, invoiceId: string) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/finance/invoices/${invoiceId}`,
    );
  },
  postInvoice(orgId: string, invoiceId: string) {
    return bffRequest<InvoiceDto>(
      `/owner/organizations/${orgId}/finance/invoices/${invoiceId}/post`,
      { method: 'POST' },
    );
  },
  cancelInvoice(orgId: string, invoiceId: string, reversalDate: string, reason: string) {
    return bffRequest<InvoiceDto>(
      `/owner/organizations/${orgId}/finance/invoices/${invoiceId}/cancel`,
      { method: 'POST', body: { reversalDate, reason } },
    );
  },
  generateUpiQr(orgId: string, invoiceId: string, financialAccountId?: string) {
    return bffRequest<{
      invoiceNumber: string;
      paymentStatus: string;
      amount: MoneyValue;
      upiId: string;
      payeeName: string;
      upiUri: string;
      qrSvg: string;
      paymentConfirmed: boolean;
      notice: string;
    }>(
      `/owner/organizations/${orgId}/finance/invoices/${invoiceId}/upi-qr`,
      { method: 'POST', body: { financialAccountId } },
    );
  },
  sendWhatsappNotice(orgId: string, invoiceId: string) {
    return bffRequest<{ deliveredLive: boolean; provider: string; deliveryState: string; notice: string }>(
      `/owner/organizations/${orgId}/finance/invoices/${invoiceId}/whatsapp-notice`,
      { method: 'POST' },
    );
  },
  downloadInvoicePdf(orgId: string, invoiceId: string, fileName: string) {
    return downloadBffFile(
      `/owner/organizations/${orgId}/finance/invoices/${invoiceId}/pdf`,
      fileName,
    );
  },
  listRevenueSchedules(orgId: string, legalEntityId?: string) {
    return bffRequest<Array<Record<string, unknown>>>(
      `/owner/organizations/${orgId}/finance/revenue-schedules${buildQs({ legalEntityId })}`,
    );
  },
  recognizeRevenue(orgId: string, body: Record<string, unknown>) {
    return bffRequest<{ recognizedCount: number; upToDate: string }>(
      `/owner/organizations/${orgId}/finance/revenue-schedules/recognize`,
      { method: 'POST', body },
    );
  },
  listPayments(orgId: string, params: { legalEntityId?: string; branchId?: string; status?: string }) {
    return bffRequest<{ payments: PaymentDto[] }>(
      `/owner/organizations/${orgId}/finance/payments${buildQs(params)}`,
    );
  },
  recordPayment(orgId: string, body: Record<string, unknown>) {
    return bffRequest<{ payment: PaymentDto }>(
      `/owner/organizations/${orgId}/finance/payments`,
      { method: 'POST', body },
    );
  },
  verifyPayment(orgId: string, paymentId: string, body: Record<string, unknown>) {
    return bffRequest<PaymentDto>(
      `/owner/organizations/${orgId}/finance/payments/${paymentId}/verify`,
      { method: 'POST', body },
    );
  },
  allocatePayment(orgId: string, paymentId: string, allocations: Array<{ invoiceId: string; amountPaiseStr: string }>) {
    return bffRequest<PaymentDto>(
      `/owner/organizations/${orgId}/finance/payments/${paymentId}/allocate`,
      { method: 'POST', body: { allocations } },
    );
  },
  downloadReceiptPdf(orgId: string, paymentId: string, fileName: string) {
    return downloadBffFile(
      `/owner/organizations/${orgId}/finance/payments/${paymentId}/receipt.pdf`,
      fileName,
    );
  },
  listCreditNotes(orgId: string, legalEntityId?: string) {
    return bffRequest<Array<Record<string, unknown>>>(
      `/owner/organizations/${orgId}/finance/credit-notes${buildQs({ legalEntityId })}`,
    );
  },
  createCreditNote(orgId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/finance/credit-notes`,
      { method: 'POST', body },
    );
  },
  postCreditNote(orgId: string, creditNoteId: string) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/finance/credit-notes/${creditNoteId}/post`,
      { method: 'POST' },
    );
  },
  listRefunds(orgId: string, legalEntityId?: string) {
    return bffRequest<Array<Record<string, unknown>>>(
      `/owner/organizations/${orgId}/finance/refunds${buildQs({ legalEntityId })}`,
    );
  },
  createRefund(orgId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/finance/refunds`,
      { method: 'POST', body },
    );
  },
  postRefund(orgId: string, refundId: string) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/finance/refunds/${refundId}/post`,
      { method: 'POST' },
    );
  },
  listPaymentProviders(orgId: string, legalEntityId?: string) {
    return bffRequest<{ legalEntityId: string; liveGatewayAllowedInCurrentPhase: boolean; configs: Array<Record<string, unknown>> }>(
      `/owner/organizations/${orgId}/finance/payment-providers${buildQs({ legalEntityId })}`,
    );
  },
  upsertPaymentProvider(orgId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/finance/payment-providers`,
      { method: 'POST', body },
    );
  },
};
