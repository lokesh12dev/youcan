# FORGE FITNESS Owner OS — Financial Statements & Calculation Specification

## 1. Authoritative Data Source
All 6 financial reports query strictly `POSTED` `JournalEntry` rows (`status = 'POSTED'`) inside PostgreSQL for the authorized `Organization` & `LegalEntity` (and optional `Branch` filter for segment/P&L views). `DRAFT`, `REVIEW`, and `REJECTED` entries are excluded.

## 2. Six Core Reports

### A. General Ledger (`GET .../reports/general-ledger`)
- Filters: `accountId` (required or grouped), `from`, `to`, `branchId`, pagination (`cursor`/`limit`).
- **Opening Balance:** Net balance (`SUM(debit - credit)` or signed by normal balance) of all `POSTED` lines for that account strictly with `postingDate < from`.
- **Period Entries:** Ordered deterministically by `postingDate ASC, postedAt ASC, voucherNumber ASC, lineOrder ASC, id ASC`.
- **Running Balance:** Calculated cumulatively in integer paise without floating-point accumulation (`openingBalance + delta_1 + delta_2 ...`).
- Supports CSV export (`REPORT_EXPORT` permission, neutralizes spreadsheet formula injection `=`, `+`, `-`, `@` on text cells!).

### B. Trial Balance (`GET .../reports/trial-balance`)
- Filters: `asOf` (date) or `from`/`to` (`opening`, `periodDebit`, `periodCredit`, `closingDebit`, `closingCredit`), optional `includeZeroBalances`.
- **Mathematical Conservation Check:** $\sum \text{Closing Debit} = \sum \text{Closing Credit}$, returning `differencePaiseStr: "0"`, `isBalanced: true`.

### C. Profit & Loss / Income Statement (`GET .../reports/profit-and-loss`)
- Filters: `from`, `to`, `branchId`, `compareFrom`/`compareTo` (prior period comparison), `monthlyBreakdown`.
- Excludes `entryType = 'YEAR_END_CLOSE'` closing entries so prior-year zeroing entries do not distort P&L periods.
- Sections: `Income (4xxx)`, `COGS (5xxx)`, `Gross Profit`, `Operating Expenses (6010-6080, 6110, 6990)`, `Operating EBITDA`, `Interest & Depreciation (6090, 6100)`, `Net Profit`.
- **Zero-Revenue Margin Guard:** Returns `grossMarginPct: null`, `ebitdaMarginPct: null`, `netMarginPct: null` (`"N/A"`) when total revenue is `0` (`division by zero` prohibited).

### D. Balance Sheet (`GET .../reports/balance-sheet`)
- Filter: `asOf` (required), entity-wide (`LegalEntity` level; warns if filtered to single branch since Assets/Equity/Bank span entities).
- **Non-Duplication Current Period Earnings Rule:**
  - `3100 Retained Earnings` contains cumulative closed prior-FY balances (`YEAR_END_CLOSE`).
  - `Unclosed Current Period Earnings` sums `SUM(Income 4xxx) - SUM(COGS 5xxx) - SUM(Expenses 6xxx)` across all posted journals with `postingDate <= asOf` (which equals exact unclosed net income because `YEAR_END_CLOSE` zeros out closed FYs into `3100`).
- Verifies `totalAssets === totalLiabilitiesAndEquity` (`reconciliationDifferencePaiseStr === "0"`, `isBalanced === true`).

### E. Cash Flow Statement (`GET .../reports/cash-flow`)
- Filters: `from`, `to`.
- Cash & Cash Equivalents Pool: accounts with `isCashAccount = true` OR `isBankAccount = true` (`1010`, `1020`, `1040`).
- **Intra-Cash Transfer Elimination:** Entries moving strictly between Cash/Bank pool accounts (e.g., `DR 1020 Bank / CR 1010 Cash` deposit) net to `0` overall and are reported in `internalTransfers[]` without inflating Operating/Investing/Financing cash flow!
- **External Counterparty Classification (Direct Cash Flow Method):** Each cash-pool journal's non-cash counterpart lines allocate cash inflows/outflows by counterparty `Account.cashFlowCategory` (`OPERATING`, `INVESTING`, `FINANCING`). Any unmapped counterparty line sets `hasUnclassifiedCashLines: true` and warns explicitly rather than dropping/fabricating numbers!
- **Proof Check:** `openingCash + operatingCash + investingCash + financingCash === closingCash`.

### F. Statement of Owner's Equity (`GET .../reports/owner-equity`)
- Filters: `from`, `to`.
- Reconciles `Opening Equity` (`3010`, `3020`, `3030`, `3100` prior to `from`) `+ Capital Contributions (3020 period credits)` `- Owner Drawings (3030 period debits)` `+ Net Profit / (Loss) for Period` `+ Opening Balance Offset Net Movement (3900)` `= Closing Equity`, matching Balance Sheet `Total Equity` (`differencePaiseStr === "0"`).
