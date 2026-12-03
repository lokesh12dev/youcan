# FORGE FITNESS Owner OS — Phase 2 Accounting Test Evidence Report

> **Verification Date:** 2026-12-03  
> **Scope:** Owner Phase 2 — Double-Entry Accounting Core (`PostgreSQL 16`, `forge-backend/`, `forge-owner-web/`, `forge-app/`)  
> **Strict Honesty Guarantee:** Every command output, latency measurement, row count, and screenshot reported below was directly executed and observed after the final edits on each respective stack. Unverified items (e.g., macOS iOS `.ipa` builds without Xcode) are explicitly noted.

---

## 1. Pre-Flight Baseline Verification (Pre-Phase-2)

1. **PostgreSQL Backup & Restore (`forge_dev` -> temporary `forge_restore_verify`):**
   - `pg_dump -Fc forge_dev` (`411K`) restored cleanly into temporary `forge_restore_verify`, verified exact row parity (`User=3`, `Exercise=4501`, `Gym=1713`, `Organization=1`, `LegalEntity=1`, `Branch=2`, `OrgMembership=2`, `OwnerAuditLog=3`), then dropped temporary DB.
   - `forge_dev` remained completely untouched across all Phase 2 automated E2E, benchmark, and Playwright tests (final `psql` check: `users=3`, `orgs=1`, `journals=0`, `accounts=0`, `exercises=4501`, `gyms=1713`).
2. **Exercise Catalog `467 -> 4,501` & Legacy `ErpTransaction` Audit:**
   - Verified `Exercise Catalog.csv` contains `4,500` `Asset ID`s (`674` exact SHA-256 `Duplicate of` flags, `621` distinct lowercase names, `0` missing organized paths on disk) plus `assetId='385'` preserved from prior SQLite migration = `4,501` in `forge_dev`.
   - `ErpTransaction` holds 4 legacy stub rows (`MEMBERSHIP_REVENUE 185000`, `PT_REVENUE 60000`, `TRAINER_PAYOUT 36000`, `EXPENSE 22000`) left isolated — never auto-converted into Phase 2 accounting journals.

---

## 2. Database Schema, Migration & PostgreSQL Invariants (`0002_owner_phase2_accounting_core`)

- Applied migration `forge-backend/prisma/migrations/0002_owner_phase2_accounting_core/migration.sql` to both `forge_dev` and `forge_test`.
- **Database CHECK Constraints Verified:**
  - `chk_journal_line_non_negative`
  - `chk_journal_line_single_side`
  - `chk_journal_line_non_zero`
  - `chk_journal_entry_non_negative_totals`
- **Database Triggers Verified (`owner-phase2-accounting.e2e-spec.ts`):**
  - `trg_verify_posted_journal_commit` (`CONSTRAINT TRIGGER ... DEFERRABLE INITIALLY DEFERRED`): rejects unbalanced `POSTED` entries (`SUM(debitPaise) != SUM(creditPaise)` or `count < 2`) and rejects posting into `LOCKED` `FiscalPeriod` even on raw SQL inserts/updates; paired with `SET CONSTRAINTS ALL IMMEDIATE` inside interactive Prisma transactions so deferred trigger errors fail reliably before commit.
  - `trg_guard_posted_journal_entry` & `trg_guard_posted_journal_line`: block `UPDATE` and `DELETE` on `POSTED` journals and their lines in raw SQL (`EXCEPTION` raised and row intact).
- **Performance Indexes Deployed:**
  - `JournalLine_accountId_entry_cover_idx` (covering index for Trial Balance & General Ledger aggregations)
  - `JournalEntry_posted_entity_date_idx` (partial covering index `WHERE status = 'POSTED'`)

---

## 3. Automated Test Suites (Post-Final-Edit Results)

### A. `forge-backend/` (NestJS + Prisma + PostgreSQL `forge_test`)
- `./node_modules/.bin/tsc --noEmit` → Exit `0` (`0` errors)
- `npm run build` (`nest build`) → Exit `0`
- `npm test` (`jest`) → **2 suites passed, 9 tests passed** (`money.helper.spec.ts` [5], `owner-phase1.spec.ts` [4]) including `BigInt` precision & `> Number.MAX_SAFE_INTEGER` lossless `MoneyHelper` tests (`LosslessMoneyDto`).
- `npm run test:e2e` (strictly against `forge_test`) → **4 suites passed, 15 tests passed** (`8.221s` after final backend edits; also verified twice consecutively earlier `7.684s` & `7.019s`):
  - `test/owner-phase2-accounting.e2e-spec.ts` (**4/4 tests**):
    1. Canonical 46-account COA seeding idempotency, hierarchy cycle rejection, cross-entity parent rejection, and system account deactivation guard (`400`).
    2. Raw SQL verification of `trg_verify_posted_journal_commit`, `CHECK` constraints, and `trg_guard_posted_journal_entry` / `trg_guard_posted_journal_line` immutability triggers.
    3. Complete ₹6,000 (`600,000` paise) 3-month deferred accrual lifecycle + branch OpEx + depreciation + reversing entry verification across all 6 financial statements (`Trial Balance`, `Profit & Loss`, `Balance Sheet`, `Cash Flow`, `Owner Equity`, `General Ledger`), sub-account integrity, `> MAX_SAFE_INTEGER` precision, and CSV formula-injection neutralization (`'=CMD(...)` prefixed safely).
    4. `FiscalPeriod` lock/soft-close/Owner-only audited reopen, `YEAR_END_CLOSE` non-duplication, and strict cross-org & role-based permission isolation (`403`).
  - `test/owner-phase1.e2e-spec.ts` (**3/3 tests**)
  - `test/app.e2e-spec.ts` (**5/5 tests**)
  - `test/stage2-workouts.e2e-spec.ts` (**3/3 tests**)

### B. `forge-owner-web/` (Next.js 15 App Router + BFF)
- `./node_modules/.bin/tsc --noEmit` → Exit `0`
- `npm run lint` (`eslint .`) → Exit `0` (`0` errors / warnings)
- `npm run build` (`next build`) → Exit `0` (`29` routes compiled cleanly: `app/api/auth/*`, `app/api/proxy/[...path]`, `/owner/overview`, `/owner/reports`, `/owner/settings`, and all `17` `/owner/accounting/*` views).
- **BFF `HttpOnly` Cookie Auth Verification (`grep` + Playwright):**
  - `grep -rn "localStorage\|sessionStorage\|forge_owner_jwt"` confirms ZERO JWT storage/reads anywhere in `app/`, `components/`, `lib/` (`LEGACY_TOKEN_KEY` exists solely in `localStorage.removeItem`).
  - Playwright inspected browser cookie jar & storage: `forge_owner_session` verified `httpOnly: true`, invisible to `document.cookie`, cleared on `Sign Out`.

### C. `forge-app/` (Flutter Pocket Owner)
- `flutter analyze` → `No issues found!`
- `flutter test -j 1` → **21/21 tests passed** (`00:34` under `caffeinate -is`), including:
  - `owner_phase2_accounting_test.dart`: `ForgeBigIntMoney` formatting beyond `Number.MAX_SAFE_INTEGER` and `PocketOwnerShell` Finance tab rendering all 4 sub-views (`Summary`, `Balances`, `Journals`, `Statements`) at `390×844` with offline write blocker.
- `flutter build apk --debug` → `✓ Built build/app/outputs/flutter-apk/app-debug.apk`
- **Native iOS Build:** Blocked on macOS host (`CommandLineTools` only; `xcodebuild` / CocoaPods `pod` missing).

---

## 4. Synthetic Performance Benchmarks (`forge_test`)

Executed via `forge-backend/scripts/benchmark-accounting.ts` inserting verified `POSTED` double-entry rows in `1,000`-entry batches and running warm report queries + `EXPLAIN ANALYZE`:

| Scale | Entries | Verified `POSTED` Lines | Batch Insert (`ms`) | Trial Balance (`ms`) | Profit & Loss (`ms`) | General Ledger Page 50 (`ms`) | Cash Flow Pool Check (`ms`) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **1,000 lines** | 500 | 1,000 | `179.99` | `1.35` | `2.25` | `1.22` | `2.84` |
| **10,000 lines** | 5,000 | 10,000 | `1,469.23` | `6.12` | `6.59` | `1.66` | `14.61` |
| **100,000 lines** | 50,000 | 100,000 | `915,824.01` | `27.55` | `133.32` | `2.25` | `120.66` |

> **Note on `100k` `batchInsertMs`:** Each chunk fires `POSTED` deferred trigger verification across 1,000 entries inside Docker Postgres on macOS; wall-clock elapsed time (`hrtime.bigint()`) included trigger/WAL/checkpoint I/O and host sleep overhead. Query latencies at 100k `POSTED` lines stayed fast (`2.25 ms` GL page, `27.55 ms` Trial Balance).

**Observed `EXPLAIN ANALYZE` Plans @ `100,000` `POSTED` Lines:**
- **Trial Balance:** `Index Only Scan using "JournalLine_accountId_entry_cover_idx" on "JournalLine" jl (actual time=0.011..12.678 rows=100226 loops=1)` -> `Merge Right Join` -> `HashAggregate` (`Execution Time: 36.960 ms`).
- **General Ledger (Limit 50):** `Index Scan using "JournalEntry_posted_entity_date_idx" on "JournalEntry" je (actual time=0.019..0.052 rows=51 loops=1)` -> `Incremental Sort` (`Presorted Key: je."postingDate", je."postedAt"`) -> `Limit` (`Execution Time: 0.475 ms`).

---

## 5. End-to-End Browser Verification & Captured Screenshots (Chrome Playwright)

Executed `verify_phase2_web.mjs` against production-built Next.js (`127.0.0.1:3046`) + NestJS (`127.0.0.1:3045`) backed by `forge_test`:
- **Assertions Passed (`PLAYWRIGHT_PHASE2_VERIFICATION_ALL_PASSED`):**
  - `0` console errors, `0` page errors, `0` HTTP `5xx` responses.
  - BFF `HttpOnly` cookie session flow (`login` -> active workspace -> `logout` cookie cleared).
  - Full accounting flow: `Initialize Standard Gym COA` -> `Load Demo Dataset` (`[DEMO]` banner verified) -> `Simple`/`Accountant` mode switch -> `Add Custom Sub-Account` (`1025`) -> Account Ledger drilldown -> `New Manual Journal` (`JV-FY2627-000001`) -> `Preview` -> `Post to Ledger` -> `Reverse Entry` (`REV-FY2627-000001`) -> `General Ledger` + CSV export download verified non-empty -> `Trial Balance` -> `Profit & Loss` -> `Balance Sheet` (`Assets === Liabilities + Equity (Diff: ₹0.00)`) -> `Cash Flow` (`Reconciled to Closing Cash & Bank`, intra-cash transfer eliminated) -> `Owner Equity` -> `Opening Balances` (`OB-FY2627-000001` with `3900` residual warning) -> `Fiscal Periods` (`Soft Close` -> `Hard Lock` -> `Owner Reopen` with mandatory audit reason) -> `Reversals` -> `Accounting Settings` (`20` Posting Rules verified) -> `Reports Hub` -> `Owner Overview` -> Dark Mode toggle -> Responsive Mobile `390×844` (zero horizontal overflow) -> `Sign Out`.
- **16 Verified Screenshots (`<appDataDir>/brain/5a4cf187-f6ab-434a-a14e-48dca6de4c6f/shots/phase2_*.png`):**
  - `phase2_01_accounting_overview_light.png` through `phase2_12_fiscal_periods_light.png` (Light Mode)
  - `phase2_13_accounting_overview_dark.png`, `phase2_14_balance_sheet_dark.png`, `phase2_15_journals_dark.png` (Dark Mode)
  - `phase2_16_mobile_390x844_accounting.png` (`390×844` Mobile Viewport)

---

## 6. Default Pilot Boundary & Deferred Items

- Root `.env` / `.env.example` flags verified intact: `ENABLE_PHASE2_WORKSPACES="false"`, `ENABLE_OWNER_CONSOLE="false"`, `ENABLE_OPENWA_LIVE="false"`, `ENABLE_INSTAGRAM_LIVE="false"`.
- **Phase 3–7 Intentionally Deferred:** Automated billing, member subscriptions/invoices, Debt Center, bank statement import/reconciliation UI, CRM pipeline/campaigns, purchasing/inventory, payroll, and live OpenWA/Instagram adapters remain unbuilt / explicitly scheduled for Phases 3–7.
