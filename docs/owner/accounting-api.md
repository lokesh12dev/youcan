# FORGE FITNESS Owner OS — Phase 2 Accounting API Specification

Base prefix: `/api/v1/owner/organizations/:orgId/accounting`  
All routes enforce `RateLimitGuard -> JwtAuthGuard -> PilotFeatureGuard (@Phase2Only) -> OwnerConsoleGuard (@OwnerConsoleOnly) -> OwnerRbacGuard` (`@OrgScopeFrom('params', 'orgId')` + verified `LegalEntity` ownership inside `orgId`). Identity always comes from JWT (`req.user.userId`).

Every money field returns `LosslessMoneyDto` (`{ amountPaiseStr, amountDecimal, currency, currencyExponent }`).

## Endpoints
- **Bootstrap / Workspace Summary:**
  - `GET /overview?legalEntityId=&branchId=&from=&to=` (`ACCOUNTING_READ`)
  - `POST /initialize` (`ACCOUNT_CREATE`) -> Idempotently seeds COA (`AccountGroup` + canonical `Account`s), default Fiscal Year (`Apr–Mar` or org start month) + 12 `FiscalPeriod`s, `AccountingSettings`, `TaxCode`s (`GST_18`, `GST_12`, `GST_5`, `GST_0`), `CostCenter`s from existing `Branch`es, `DocumentSequence`s, and `PostingRule`s (`20` rules).
- **Chart of Accounts & Sub-Accounts:**
  - `GET /accounts?legalEntityId=&type=&search=&includeInactive=` (`ACCOUNTING_READ`)
  - `POST /accounts` (`ACCOUNT_CREATE`)
  - `PATCH /accounts/:accountId` (`ACCOUNT_UPDATE`)
  - `GET /accounts/:accountId/ledger?from=&to=&branchId=&cursor=&limit=` (`ACCOUNTING_READ`)
- **Fiscal Years & Periods:**
  - `GET /fiscal-years?legalEntityId=` (`ACCOUNTING_READ`)
  - `POST /fiscal-years` (`FISCAL_PERIOD_LOCK` / `OWNER` or `ACCOUNTANT`)
  - `POST /fiscal-periods/:periodId/lock` (`FISCAL_PERIOD_LOCK`)
  - `POST /fiscal-periods/:periodId/soft-close` (`FISCAL_PERIOD_LOCK`)
  - `POST /fiscal-periods/:periodId/reopen` (`FISCAL_PERIOD_REOPEN`, mandatory `reason`)
  - `POST /fiscal-years/:fiscalYearId/close` (`FISCAL_PERIOD_LOCK`, posts `YEAR_END_CLOSE` transfer of P&L to `3100 Retained Earnings`)
- **Journals & Workflows:**
  - `GET /journals?legalEntityId=&status=&entryType=&from=&to=&branchId=&search=&cursor=&limit=` (`ACCOUNTING_READ`)
  - `POST /journals` (`JOURNAL_CREATE`) -> Creates `DRAFT` (respects `idempotencyKey`)
  - `GET /journals/:journalId` (`ACCOUNTING_READ`)
  - `PATCH /journals/:journalId` (`JOURNAL_CREATE`) -> Edit `DRAFT` only (`409` if posted)
  - `POST /journals/:journalId/preview` (`ACCOUNTING_READ`) -> Validates & previews impact
  - `POST /journals/:journalId/submit-review` (`JOURNAL_CREATE`) -> `DRAFT -> REVIEW`
  - `POST /journals/:journalId/approve` (`JOURNAL_APPROVE`) -> `REVIEW -> APPROVED`
  - `POST /journals/:journalId/post` (`JOURNAL_POST`) -> Allocates `DocumentSequence`, validates `FiscalPeriod`, transitions to immutable `POSTED`
  - `POST /journals/:journalId/reverse` (`JOURNAL_REVERSE`) -> Posts compensating `REVERSAL` entry + `JournalReversal` record
- **Opening Balances:**
  - `GET /opening-balances?legalEntityId=` (`ACCOUNTING_READ`)
  - `POST /opening-balances` (`OPENING_BALANCE_POST`) -> Draft/preview/post opening balance batch (`OB-...`)
- **Settings, Tax Codes, Cost Centers & Posting Rules:**
  - `GET /settings?legalEntityId=` (`ACCOUNTING_READ`)
  - `PATCH /settings` (`SETTINGS_WRITE`)
  - `GET /posting-rules?legalEntityId=` (`ACCOUNTING_READ`)
  - `GET /tax-codes?legalEntityId=` (`ACCOUNTING_READ`)
  - `POST /tax-codes` (`ACCOUNT_UPDATE`)
  - `GET /reversals?legalEntityId=` (`ACCOUNTING_READ`)
- **Financial Reports:**
  - `GET /reports/general-ledger?legalEntityId=&accountId=&from=&to=&branchId=&cursor=&limit=` (`REPORTS_READ` or `ACCOUNTING_READ`)
  - `GET /reports/general-ledger/export?legalEntityId=&accountId=&from=&to=&branchId=` (`REPORT_EXPORT`) -> Safe CSV download
  - `GET /reports/trial-balance?legalEntityId=&from=&to=&asOf=&includeZero=` (`REPORTS_READ`)
  - `GET /reports/profit-and-loss?legalEntityId=&from=&to=&branchId=&compareFrom=&compareTo=&monthlyBreakdown=` (`REPORTS_READ`)
  - `GET /reports/balance-sheet?legalEntityId=&asOf=` (`REPORTS_READ`)
  - `GET /reports/cash-flow?legalEntityId=&from=&to=` (`REPORTS_READ`)
  - `GET /reports/owner-equity?legalEntityId=&from=&to=` (`REPORTS_READ`)
  - `GET /reports/export/:reportType?legalEntityId=...` (`REPORT_EXPORT`) -> CSV export (`trial-balance`, `profit-and-loss`, `balance-sheet`, `cash-flow`, `owner-equity`)
- **Demo Seed Trigger (Owner Dev/Demo Flag Only, Explicitly Labeled):**
  - `POST /demo-seed` (`OWNER` role only) -> Runs explicitly labeled sample 3-month accrual gym dataset (`"SAMPLE ACCOUNTING DEMO DATASET — NOT LIVE MEMBER DATA"`). Disabled in production mode (`NODE_ENV=production` -> `403`).
