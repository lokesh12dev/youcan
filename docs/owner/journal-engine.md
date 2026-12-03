# FORGE FITNESS Owner OS — Journal Engine, Lifecycle & Database Triggers

## 1. Entry Types & Workflow Lifecycle

- **Supported `JournalEntryType`:** `STANDARD`, `ADJUSTMENT`, `OPENING_BALANCE`, `REVERSAL`, `SYSTEM_POSTING`, `YEAR_END_CLOSE`.
- **Approval Configuration (`AccountingSettings.requireJournalApproval`):**
  - Default `true`: `DRAFT -> REVIEW -> APPROVED -> POSTED`.
  - When `requireJournalApproval = false`: `DRAFT -> POSTED` allowed in one authorized `JOURNAL_POST` step (still creating audit log & sequential voucher number).
  - Self-approval safeguard (`preventSelfApproval = true` setting): creator cannot both `APPROVE` and `POST` their own large journal when enabled (`OWNER` or separate `ACCOUNTANT` approves).

## 2. Posting Transaction Sequence (`Serializable` / `ReadCommitted` + Row Locks)

Inside one atomic `prisma.$transaction`:
1. Verify `FiscalPeriod` exists covering `postingDate`, belongs to `legalEntityId`, and is `OPEN` (or `SOFT_CLOSED` only if actor holds `FISCAL_PERIOD_OVERRIDE` — `LOCKED` always returns `403`).
2. Verify `lines.length >= 2`, every line has non-negative integers (`debit > 0 XOR credit > 0`), and `SUM(debitPaise) === SUM(creditPaise) > 0`.
3. Verify every `Account` belongs to `legalEntityId`, is `isActive = true`, has `isGroup = false` (`allowManualPosting = true` for manual entries), and any non-null `branchId` belongs to `legalEntityId`.
4. Lock `(legalEntityId, fiscalYearId, docType)` row in `DocumentSequence` using `SELECT ... FOR UPDATE`, increment `lastNumber`, and format voucher code (e.g. `JV-FY2627-000001`).
5. Transition `JournalEntry.status` -> `'POSTED'`, write immutable `postedByUserId` / `postedAt` / totals, and append `OwnerAuditLog`.
6. PostgreSQL `CONSTRAINT TRIGGER` (`DEFERRABLE INITIALLY DEFERRED`) re-verifies all invariants at `COMMIT`.

## 3. Reversals (`JournalReversal`)

- A `POSTED` entry (`JV-FY2627-000001`) can never be modified or deleted (PostgreSQL trigger raises `EXCEPTION`).
- `POST /journals/:id/reverse`:
  - Checks no existing `JournalReversal` exists for `originalJournalId` (`409` duplicate reversal rejected).
  - Checks target reversal `postingDate` falls in a non-`LOCKED` `FiscalPeriod`.
  - Creates new `JournalEntry` (`entryType = 'REVERSAL'`) swapping `debitPaise <-> creditPaise` for every line, immediately posts with its own `REV-...` voucher sequence, and inserts `JournalReversal(originalJournalId, reversalJournalId, reason, reversedByUserId)`.
  - Original journal row itself is untouched!
