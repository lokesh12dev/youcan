# FORGE FITNESS Owner OS — Phase 2 Accounting RBAC Permissions Matrix

## 1. Fine-Grained Accounting Permission Tokens

Added cleanly to `OWNER_PERMISSIONS` in `forge-backend/src/owner/rbac/permissions.ts`:
- `ACCOUNTING_READ`
- `ACCOUNT_CREATE`
- `ACCOUNT_UPDATE`
- `JOURNAL_CREATE`
- `JOURNAL_APPROVE`
- `JOURNAL_POST`
- `JOURNAL_REVERSE`
- `OPENING_BALANCE_POST`
- `REPORTS_READ` *(existing, retained)*
- `REPORT_EXPORT`
- `FISCAL_PERIOD_LOCK`
- `FISCAL_PERIOD_REOPEN`

## 2. Role Mapping Matrix (9 Canonical Roles)

| Role | `ACCOUNTING_READ` | `ACCOUNT_CREATE/UPDATE` | `JOURNAL_CREATE` | `JOURNAL_APPROVE` | `JOURNAL_POST` | `JOURNAL_REVERSE` | `OPENING_BALANCE_POST` | `FISCAL_PERIOD_LOCK` | `FISCAL_PERIOD_REOPEN` | `REPORTS_READ` | `REPORT_EXPORT` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`OWNER`** | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| **`ACCOUNTANT`** | Yes | Yes | Yes | No *(unless non-self / configured)* | Yes | Yes | Yes | Yes | **NO (`403`)** | Yes | Yes |
| **`AUDITOR`** | Yes | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | Yes | Yes |
| **`BRANCH_MANAGER`** | **NO** *(except `REPORTS_READ` scoped branch P&L summary only!)* | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | Scoped Branch Only | **NO** |
| **`SALES_RECEPTION`** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** |
| **`TRAINER`** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** |
| **`INVENTORY_MANAGER`** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** |
| **`HR_MANAGER`** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** |
| **`MEMBER`** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** | **NO** |

### Privacy & Cross-Tenant Isolation Guarantees
- `AUDITOR` can inspect accounts, journals, reversals, and financial reports read-only and export reports, receiving `403` on every write endpoint (`POST/PATCH`).
- `BRANCH_MANAGER` can view **only their assigned branch P&L**, receiving `403` on COA edits, Balance Sheet/Equity/Entity Cash Flow, journals, period locks, or other branches.
- `LegalEntity` IDs passed in params/query/body are strictly verified to belong to `:orgId` (`OwnerRbacGuard` + service check -> `404`/`403` across orgs).
- `forge-owner-web` stores auth tokens **exclusively in server-side `HttpOnly; SameSite=Lax` cookies** via Next.js BFF Route Handlers (`/api/auth/*` and `/api/proxy/*`), eliminating `localStorage` JWT XSS exposure!
