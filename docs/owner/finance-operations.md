# FORGE FITNESS Owner OS — Phase 3 Finance Operations Architecture

## 1. Authoritative Single-Ledger Principle

Phase 3 adds day-to-day operational gym finance (`forge-backend/src/owner/finance/`) on top of the Phase 2 double-entry core (`forge-backend/src/owner/accounting/`). **No second financial ledger exists.** Every posted financial event — Invoices, Payments, Revenue Recognition, Credit Notes, Refunds, Operating Expenses, Payable Settlements, Loan Disbursements & Repayments, Internal Transfers, and Owner Contributions/Drawings — posts idempotent, balanced `POSTED` journals through `AccountingPostingService`.

## 2. Sub-Modules (`forge-backend/src/owner/finance/`)

- `banking.service.ts` — Bank & Cash sub-accounts (`10xx`), internal `CashTransfer`, Money In/Out events, CSV statement import & deduplication, split-pane reconciliation & matching.
- `debt.service.ts` — AR/AP `?asOf` historical aging, `settlePayable`, `Loan` origination & amortization schedules (`FIXED_FLAT`, `REDUCING_BALANCE`, `MANUAL`), `1100`/`2010`/`2510` GL control reconciliation.
- `expenses-budgets.service.ts` — 15 seeded expense categories with `CAPITAL_BLOCKED`/`LOAN_BLOCKED`/`STOCK_BLOCKED` OpEx guards, approval/posting/reversal (`reverseJournalInTx`), recurring templates, read-only budgets, accrual Profit Tracker.
- `clients-plans.service.ts` — `Customer` directory with household-safe shared phone warnings, `Client 360` with Member Privacy Firewall, `MembershipPlan`, `MembershipContract` (syncing `GymMembership` only when `linkedUserId` is present).
- `billing.service.ts` — GST-configurable `Invoice` engine, `RevenueRecognitionSchedule`, row-locked `Payment` & `PaymentAllocation`, `CreditNote`, `Refund`, `%PDF-1.4` generators, ISO 18004 `upi://pay` QR matrix, P6 `MockMessagingProvider` boundary.
- `payment-adapter.service.ts` — Razorpay Sandbox configuration & HMAC-SHA256 webhook verification (live processing blocked).
- `attachments.service.ts` — Private disk receipts/photos under `.private_uploads/` with magic-byte validation, SHA-256 checksums, non-authoritative metadata hints, and authorized RBAC downloads.

## 3. Known Limitations & Boundaries

- All monetary persistence uses `BigInt` paise (`@db.BigInt`) serialized via `LosslessMoneyDto` (`amountPaiseStr` + `amountDecimal`), never floats or raw `BigInt` JSON properties.
- External live WhatsApp (`ENABLE_OPENWA_LIVE=false`), Instagram (`ENABLE_INSTAGRAM_LIVE=false`), and live payment gateway settlements remain explicitly blocked in Phase 3.
