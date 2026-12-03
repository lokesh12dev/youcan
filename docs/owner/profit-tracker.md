# FORGE FITNESS Owner OS — Profit Tracker & Accrual Reality

## 1. Accrual Basis & Exact Profit Calculation

`GET /finance/performance/profit-tracker` queries `POSTED` Phase 2 `JournalLine` balances directly (`YEAR_END_CLOSE` and its reversals excluded):
- **Recognized Revenue:** `4xxx` (`CREDIT - DEBIT`)
- **COGS (`Direct Costs`):** `5xxx` (`DEBIT - CREDIT`)
- **Gross Profit & Margin:** `Recognized Revenue - COGS`
- **Operating EBITDA:** `Gross Profit - Operating Expenses` (`6xxx` excluding `6090` Interest and `6100` Depreciation)
- **Net Profit & Margin:** `Operating EBITDA - 6090 Loan Interest - 6100 Depreciation`

## 2. Cash vs Accrual Reality Check

To help gym owners understand why collected cash differs from accounting profit, Profit Tracker surfaces read-only balance-sheet/cash context alongside Profit KPIs:
- Period cash collected (`1010`/`1020`/`1030` receipts & transfers)
- Outstanding Unearned Membership Revenue liability (`2110`)
- Outstanding Loan Principal liability (`2510`)
- Prior-period comparison (`compareFrom` / `compareTo`) with variance %, monthly trend breakdown, and branch profitability comparison (when caller holds `hasAllBranchAccess`).
