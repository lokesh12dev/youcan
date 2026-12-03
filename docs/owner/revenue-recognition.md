# FORGE FITNESS Owner OS — Deferred Revenue Recognition

## 1. Straight-Line Schedule Generation (`2110`)

When a posted invoice contains line items with `deferRevenue = true` and `deferralMonths > 1` (e.g., 3-month membership `₹6,000.00`), `BillingService` posts the initial invoice credit to `2110 Unearned Membership Revenue` and persists:
- One `RevenueRecognitionSchedule` linked `1:1` to the `Invoice` (`totalRecognizablePaise`, `recognizedPaise = 0`, `status = ACTIVE`).
- Monthly `RevenueRecognitionInstallment` rows distributed via integer floor + remainder allocation onto exact monthly recognition dates (`start + periodIdx` months) so $\sum \text{installments} \equiv \text{totalRecognizablePaise}$.

## 2. Idempotent Periodic Recognition (`POST /finance/revenue-schedules/recognize`)

Executing `recognizeDueRevenue(orgId, actorUserId, { legalEntityId, upToDate, dryRun })` (`REVENUE_RECOG_RUN`):
1. Selects `PENDING` installments with `recognitionDate <= upToDate`.
2. Inside per-installment atomic transactions, locks the installment, creates a balanced `JournalEntry` (`JournalSourceType.REVENUE_RECOGNITION`) via `AccountingPostingService`:
   - `DR 2110 Unearned Membership Revenue`
   - `CR 4010/4020/...` Revenue Account
3. Marks the installment `RECOGNIZED` with `journalEntryId`, incrementing `schedule.recognizedPaise` and flipping `schedule.status = COMPLETED` once `recognizedPaise === totalRecognizablePaise`. Re-running for the same `upToDate` recognizes `0` duplicate installments.
