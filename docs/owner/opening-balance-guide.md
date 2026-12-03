# FORGE FITNESS Owner OS — Opening Balance Migration Workflow

## 1. Purpose
Allows an existing gym onboarding onto FORGE FITNESS mid-operation (e.g., migrating from spreadsheets, Tally, or paper books) to establish accurate starting Asset, Liability, and Equity balances on a chosen `asOfDate` (`OPENING_BALANCE` batch) without altering prior historical operational systems.

## 2. Double-Entry Balancing via `3900 Opening Balance Offset`
- User enters opening Debit/Credit lines across balance-sheet accounts (`1xxx Assets`, `2xxx Liabilities`, `3010 Owner Capital`, `3100 Retained Earnings`).
- **Auto-Balance / Explicit Validation:**
  - Users can preview the net difference before posting.
  - If assets != liabilities + equity by choice during phased onboarding, an explicit line to **`3900 Opening Balance Offset`** may balance the `OPENING_BALANCE` journal; best-practice completion shows a warning whenever `3900 Opening Balance Offset` carries a non-zero residual balance (`should equal ₹0.00 once Capital & Retained Earnings are finalized`).
- **One Batch Per Legal Entity Go-Live (or Controlled Adjustment):** Posted `OpeningBalanceBatch` generates an immutable `JournalEntry(entryType = 'OPENING_BALANCE', voucherNumber = 'OB-...')` and locks the batch (`POSTED`). Reversing follows standard `JournalReversal` audit rules.
