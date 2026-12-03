# FORGE FITNESS Owner OS — Phase 2 Double-Entry Accounting Architecture

**Phase:** Owner Phase 2 — Double-Entry Accounting Core  
**Database:** PostgreSQL 16 (`forge_dev` / `forge_test`)  
**Ledger Invariant:** $\sum \text{Debits} = \sum \text{Credits}$ enforced at both NestJS application layer and PostgreSQL `DEFERRABLE INITIALLY DEFERRED` constraint triggers.

---

## 1. Architectural Boundaries & Legacy Reconciliation

### 1.1 Scope (Phase 2 Only)
Phase 2 establishes the authoritative double-entry General Ledger inside `forge-backend/src/owner/accounting/` alongside:
- Next.js Owner Web Console (`forge-owner-web/`) full desktop Accountant & Simple Mode accounting suite (17 destinations), upgraded with HttpOnly BFF cookie auth proxy removing `localStorage` JWT exposure.
- Flutter Pocket Owner (`forge-app/`) mobile Finance navigation, read-focused mobile views, Quick Expense/Owner Draw manual journal drafts (when permitted), and lossless `BigInt` string rendering.

### 1.2 Prohibited Scope & Pilot Safety
- `ENABLE_PHASE2_WORKSPACES` (`false`), `ENABLE_OWNER_CONSOLE` (`false`), `ENABLE_OPENWA_LIVE` (`false`), and `ENABLE_INSTAGRAM_LIVE` (`false`) keep default-off flags in `.env.example` / pilot configs.
- No CRM pipeline, Membership subscription billing, Debt Center, Bank Statement Reconciliation CSV matcher, Purchasing, Inventory, Payroll, live OpenWA WhatsApp, Instagram Graph, or live payment gateway calls are implemented in Phase 2.
- **Legacy `ErpTransaction` Disposition:** `forge_dev` retains 4 historical prototype `ErpTransaction` rows (`MEMBERSHIP_REVENUE` ₹185,000, `PT_REVENUE` ₹60,000, `TRAINER_PAYOUT` ₹36,000, `EXPENSE` ₹22,000). They lack legal entities, branches, tax splits, counterparty accounts, and double-entry lines and are formally classified as **LEGACY / DEPRECATED PILOT STUBS — NEVER AUTO-POSTED INTO ACCOUNTING JOURNALS**.

---

## 2. Multi-Entity & Branch Data Ownership

- **Authoritative Ledger Owner:** `LegalEntity` (`Organization -> LegalEntity -> Branch`).
- **Account Scoping:** `AccountGroup`, `Account`, `FiscalYear`, `FiscalPeriod`, `DocumentSequence`, `AccountingSettings`, `TaxCode`, `OpeningBalanceBatch`, and `JournalEntry` belong to one `Organization` and one `LegalEntity`.
- **Branch Allocation:** `JournalLine.branchId` (optional) records branch-level operating P&L / Cost Center attribution. Database triggers and service validation guarantee that if `JournalLine.branchId` is non-null, `Branch.legalEntityId === JournalEntry.legalEntityId`.
- **Inter-Entity Safeguard:** A single `JournalEntry` cannot debit an account in Legal Entity A and credit an account in Legal Entity B (future inter-company due-to/due-from clearing stays out of single-entry cross-entity corruption).

---

## 3. Lossless BigInt & Minor-Unit Financial Contract

JavaScript `Number` loses integer precision above `Number.MAX_SAFE_INTEGER` (`9,007,199,254,740,991` paise ≈ ₹90.07 trillion). All Phase 2 accounting DTOs use `LosslessMoneyDto`:

```json
{
  "amountPaiseStr": "9007199254740993",
  "amountDecimal": "90071992547409.93",
  "currency": "INR",
  "currencyExponent": 2
}
```

- Database columns use PostgreSQL `@db.BigInt` (`debitPaise`, `creditPaise`, `totalDebitPaise`, `totalCreditPaise`, etc.).
- Inputs accept validated integer minor-unit strings or strict fixed-scale decimal strings (`"6000.00"`), converted via `BigInt` string parsing (`MoneyHelper.decimalStringToPaise`) — zero IEEE-754 floating-point math.
- Percentage ratios (`taxRateBps`, allocation percentages) use exact integers (`bps` or `Prisma.Decimal(7,4)`) with explicit half-up integer rounding (`MoneyHelper.roundHalfUpDivision`).

---

## 4. Database-Level Defense in Depth

Even if application code has a bug or raw SQL is executed manually:
1. **`JournalLine` CHECK constraints:** `debitPaise >= 0`, `creditPaise >= 0`, `NOT (debitPaise > 0 AND creditPaise > 0)`, `(debitPaise > 0 OR creditPaise > 0)`.
2. **PostgreSQL Deferred Constraint Trigger (`DEFERRABLE INITIALLY DEFERRED`):** Fires at `COMMIT` whenever a `JournalEntry` is `POSTED`. Verifies:
   - `line_count >= 2`
   - `SUM(debitPaise) = SUM(creditPaise) AND SUM(debitPaise) > 0`
   - Every referenced `Account` is active, has `isGroup = false` & `allowManualPosting = true` (when manual), and matches `JournalEntry.legalEntityId`
   - Every non-null `JournalLine.branchId` matches `JournalEntry.legalEntityId`
   - Referenced `FiscalPeriod` is not `LOCKED` when posting occurs.
3. **PostgreSQL Immutability Trigger:**
   - Rejects any `UPDATE` or `DELETE` on `JournalEntry` where `OLD.status = 'POSTED'`.
   - Rejects any `INSERT`, `UPDATE`, or `DELETE` on `JournalLine` whose parent `JournalEntry.status = 'POSTED'`.
   - Reversals link externally via `JournalReversal(originalJournalId UNIQUE, reversalJournalId UNIQUE)` so a posted entry is bit-for-bit immutable forever.

---

## 5. Concurrency & Idempotency Controls

- **Sequential Document Numbering (`DocumentSequence`):** Allocated strictly inside the database transaction at **POST** time using `SELECT ... FOR UPDATE` row lock (per `(legalEntityId, fiscalYearId, docType)`), guaranteeing gap-free legal numbers (`JV-FY2627-000001`, `OB-FY2627-000001`, `REV-FY2627-000001`) under concurrent requests. Draft entries receive temporary draft refs (`DRAFT-...`).
- **Idempotency Key:** Unique composite `(legalEntityId, idempotencyKey)` prevents duplicate draft creation or duplicate internal event postings (`AccountingPostingService`).
- **Period Lock Serialization:** `FiscalPeriod` transitions lock the period row `FOR UPDATE` before transitioning status (`OPEN <-> SOFT_CLOSED -> LOCKED`).
