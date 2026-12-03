# FORGE FITNESS Owner OS — Credit Notes & Refunds

## 1. Credit Notes (`CreditNote`, `CN-xxxxxx`)

Posted invoices are never deleted or muted after payments/revenue recognition exist. Adjustments run via `POST /finance/credit-notes` and `POST /finance/credit-notes/:id/post` (`CREDIT_NOTE_APPROVE`):
- Splits adjustment between earned revenue reversal (`DR 4010..4050`), unearned deferred liability reversal (`DR 2110 Unearned Revenue`), and proportional Output GST reduction (`DR 2210/2220/2230`).
- Credits `1100 Accounts Receivable` (`CR 1100`), creating a `CreditNoteAllocation` that reduces `Invoice.outstandingPaise` cleanly (rejecting credit notes above remaining invoice total).

## 2. Customer Refunds (`Refund`, `REF-xxxxxx`)

`POST /finance/refunds` and `POST /finance/refunds/:id/post` (`REFUND_APPROVE`):
- Locks the target `Payment` row in Postgres and validates `refundAmountPaise <= payment.unallocatedPaise` (`409 Conflict` on over-refund attempts!).
- Decrements `payment.unallocatedPaise` and posts an immutable ledger voucher (`JournalSourceType.REFUND`):
  - `DR 2120 Customer Advances`
  - `CR Bank / Cash (10xx)`
- Preserves full payment/refund history without mutating original receipt vouchers.
