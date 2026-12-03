# FORGE FITNESS Owner OS — Payment Recording, Concurrent Allocation & Receipts

## 1. Concurrency-Safe Allocation (`SELECT ... FOR UPDATE`)

Inside `BillingService`, recording or allocating a payment executes inside `prisma.$transaction`:
1. Acquires PostgreSQL row locks (`SELECT id, "grandTotalPaise", "outstandingPaise", status FROM "Invoice" WHERE id = ... FOR UPDATE`) in deterministic ID order (deadlock-free).
2. Verifies allocated amount `<=` remaining invoice `outstandingPaise` AND `<=` payment `unallocatedPaise` (`409 Conflict` under parallel double-submit races).
3. Decrements `Invoice.outstandingPaise`, updates `paymentStatus` (`PARTIALLY_PAID` -> `PAID`), and syncs linked `MembershipContract` activation.

## 2. Double-Entry Treatment (`1100` vs `2120`)

- **Invoice Allocation Portion:** `DR Bank/Cash (10xx) / CR 1100 Accounts Receivable`.
- **Unallocated Portion (`Advance / Booking Credit`):** `DR Bank/Cash (10xx) / CR 2120 Customer Advances`.
- Later allocation of an unallocated advance (`POST /finance/payments/:paymentId/allocate`) moves liability cleanly: `DR 2120 Customer Advances / CR 1100 Accounts Receivable` with zero cash/revenue duplication.

## 3. Official Receipts (`PaymentReceipt`) & Verification Lifecycle

- Payments optionally start as `PENDING_VERIFICATION` (posting zero GL impact) until `POST /finance/payments/:paymentId/verify` (`PAYMENT_VERIFY`) confirms settlement, posts the journal, and allocates a `PaymentReceipt` (`RCP-000001`) backed by PDF download (`/receipt.pdf`).
