# FORGE FITNESS Owner OS — Expense Management & Controls

## 1. Categories & Accounting Guardrails

`ExpensesBudgetsService` seeds 15 canonical gym categories mapping to `6xxx` OpEx, `5xxx` Direct COGS, and 3 explicitly blocked non-OpEx classifications:
- `CAPITAL_BLOCKED` (`1510 Gym Equipment`) — rejected (`400`) on OpEx entry so capital equipment never distorts P&L EBITDA.
- `LOAN_BLOCKED` (`2510 Loan Principal Repayment`) — rejected (`400`) on OpEx entry so loan principal never inflates expenses (route via Debt Center -> Loans).
- `STOCK_BLOCKED` (`1200 Inventory Restock`) — rejected (`400`) on OpEx entry (deferred to Phase 4 moving-average Inventory & Purchasing).

## 2. Expense Approval Lifecycle & Reversal

- **States:** `DRAFT -> SUBMITTED -> POSTED` (plus `REJECTED` or `REVERSED`), optionally attaching private `FinancialAttachment` receipts (`PNG/JPEG/WEBP/PDF`).
- **Paid vs Unpaid Posting (`EXPENSE_POST`):**
  - Paid immediately (`isPaid = true`): `DR Category GL (plus optional Input GST 1320/1330/1340) / CR Bank/Cash (10xx)`.
  - Unpaid vendor bill (`isPaid = false`): `DR Category GL (plus Input GST) / CR 2010 Accounts Payable`, generating an open `PayableDocument` in Debt Center.
- **Immutable Reversal:** `POST /finance/expenses/:expenseId/reverse` invokes `JournalEngineService.reverseJournalInTx` inside the same database transaction, settles/voids zero-paid AP documents (rejecting reversal if AP settlements already exist), and flips status to `REVERSED`.
- **Recurring Templates:** `RecurringExpenseTemplate` generates explicit `DRAFT` expenses on demand (`generateDraftFromRecurringTemplate`), never silently auto-deducting cash.
