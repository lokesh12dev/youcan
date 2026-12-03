# FORGE FITNESS Owner OS — Fiscal Year & Fiscal Period Management

## 1. Fiscal Year Defaults & Period Structure
- Default FORGE India fiscal year: **April 1 – March 31** (`fiscalYearStartMonth = 4` -> 12 monthly `FiscalPeriod`s `P01 Apr` .. `P12 Mar`), configurable per `LegalEntity` (`fiscalYearStartMonth = 1..12`).
- Each `FiscalPeriod` stores `(legalEntityId, fiscalYearId, periodNumber, name, startDate, endDate, status)`.

## 2. Period States & Controls
1. **`OPEN`:** Normal posting allowed for `JOURNAL_POST`, `OPENING_BALANCE_POST`, `SYSTEM_POSTING`, `JOURNAL_REVERSE`.
2. **`SOFT_CLOSED`:** Blocks standard operational/manual postings (`403 Period is soft-closed`); permits authorized closing adjustments (`FISCAL_PERIOD_OVERRIDE` or `OWNER`/`ACCOUNTANT` adjusting flag with audit reason).
3. **`LOCKED`:** Hard immutable lock enforced at both service layer (`403 Fiscal period is locked`) and PostgreSQL deferred constraint trigger! No journal entry (manual, reversal, adjustment, or system) can post into a `LOCKED` period.

## 3. Reopen & Year-End Close Governance
- **Locking:** `FISCAL_PERIOD_LOCK` (`OWNER`, `ACCOUNTANT`). Records `lockedByUserId`, `lockedAt`, and immutable `OwnerAuditLog`.
- **Reopening (`LOCKED -> SOFT_CLOSED` or `SOFT_CLOSED -> OPEN`):** Requires **`OWNER` with `FISCAL_PERIOD_REOPEN`** AND a mandatory non-empty `reason` string (`>= 10 chars`). Logged as `FISCAL_PERIOD_REOPENED` in `OwnerAuditLog` with reason metadata.
- **Draft Preservation:** Locking a period does NOT delete unposted `DRAFT`s; instead, attempting to post an old draft into a `LOCKED` period fails with `403`, instructing the user to date cleanly into an open period or request authorized reopen.
