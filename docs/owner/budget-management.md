# FORGE FITNESS Owner OS — Budget Management

## 1. Read-Only Planning Layer (Zero Ledger Mutation)

`Budget` and `BudgetLine` records (`MONTHLY`, `QUARTERLY`, `ANNUAL`) are pure planning targets scoped to a `LegalEntity` (and optional `Branch` or account/category line). Creating or reading a budget **never creates `JournalEntry` rows** or modifies actual expenses or GL balances.

## 2. Actual-vs-Budget Variance (`GET /finance/budgets/:budgetId/variance`)

- Aggregates `POSTED` ledger activity strictly between `budget.startDate` and `budget.endDate` (excluding `YEAR_END_CLOSE` and closing reversals) for each budgeted expense/COGS `accountId` (scoped to `budget.branchId` if set).
- Computes:
  - `actualPaise = SUM(debitPaise - creditPaise)`
  - `variancePaise = budgetAmountPaise - actualPaise` (negative variance indicates overspend)
  - `utilizationPct = MoneyHelper.calculateRatioPctString(actualPaise, budgetAmountPaise)` (`null` when budget is `0`)
  - `overBudget: actualPaise > budgetAmountPaise`
