# FORGE FITNESS Owner OS — Receivables & Payables Aging

## 1. Aging Buckets (`?asOf=YYYY-MM-DD`)

Both `GET /finance/debt/receivables` and `GET /finance/debt/payables` compute age dynamically as `floor((asOf - dueDate) / 1 day)` against non-cancelled/open items:
- `CURRENT`: `daysOverdue <= 0`
- `BUCKET_1_30`: `1..30` days overdue
- `BUCKET_31_60`: `31..60` days overdue
- `BUCKET_61_90`: `61..90` days overdue
- `BUCKET_90_PLUS`: `> 90` days overdue

Historical reconstruction filters by `issueDate <= asOf` (`postingDate` / `payableDate`) and subtracts only settlements/allocations/credit-notes posted on or before `asOf`, enabling accurate point-in-time month-end AR/AP tie-out to the `1100` / `2010` Balance Sheet accounts.

## 2. Vendor Payable Settlements (`AP -> 2010`)

`POST /finance/debt/payables/:payableId/settle` (`EXPENSE_POST`) locks the `PayableDocument`, rejects overpayment (`409 Conflict`), creates an immutable `PayableSettlement`, transitions status (`PARTIALLY_PAID` -> `PAID`), and posts `DR 2010 Accounts Payable / CR Bank or Cash` (`JournalSourceType.PAYABLE_SETTLEMENT`).
