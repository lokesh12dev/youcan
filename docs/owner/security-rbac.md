# FORGE FITNESS Owner OS — Security, RBAC & Privacy Firewall (Corrected)

---

## 1. Canonical 9-Role RBAC Matrix (Aligned with Section 5 Authorization)

All Owner OS endpoints enforce **4 sequential security checks** after JWT verification:
1. `RateLimitGuard`
2. `JwtAuthGuard` (verifies Bearer JWT signature + `User.tokenVersion` match in DB)
3. `FeatureFlagGuard` (`PilotFeatureGuard`: `ENABLE_PHASE2_WORKSPACES === 'true'` and module-level flags like `ENABLE_OWNER_CONSOLE`)
4. `OwnerRbacGuard` (`@RequirePermission(...)` + `@RequireBranchScope()` verifying active `OrgMembership` & branch membership in PostgreSQL — **never** trusting frontend-sent `orgId`/`ownerId`/`userId`!)

| Role (`OrgRoleKey`) | Default Scope | Org / Settings | Memberships & Ops | Accounting & Reports | CRM & Leads | Purchasing & Inventory | HRMS & Payroll | Audit Logs | Member Health / `/space` Data |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1. `OWNER` | All Org Branches | Full R/W + Role Grant | Full R/W + Approvals | Full R/W + Period Lock | Full R/W + Merge | Full R/W + Write-Off | Full R/W + Payroll Run | Read Full | **DENIED** |
| 2. `BRANCH_MANAGER` | Assigned Branch(es) | Branch Settings Only | Full Branch R/W | Branch P&L View Only | Full Branch R/W | GRN + Maintenance | Branch Shift/Leave | Read Branch | **DENIED** |
| 3. `ACCOUNTANT` | Assigned Entity/Branches | Read Entity Config | Read Billing/Inv | Full COA/JE/Recon/Reports | Read Contact Only | 3-Way Match Verify | Read Payroll Summary | Read Finance | **DENIED** |
| 4. `SALES_RECEPTION` | Single Branch | **DENIED** | Check-in + POS/Pay | **DENIED** | Leads + Inbox R/W | Read SKU Stock Only | Own Punch Only | **DENIED** | **DENIED** |
| 5. `TRAINER` | Assigned Branch/Clients | **DENIED** | Read Assigned Schedule | **DENIED** | **DENIED** | **DENIED** | Own Punch & PT Commission | **DENIED** | `/space` **Consented Assigned Only** |
| 6. `INVENTORY_MANAGER` | Assigned Branch(es) | **DENIED** | **DENIED** | **DENIED** | **DENIED** | Full PO/GRN/Stock/Equipment | Own Punch Only | Read Stock Audit | **DENIED** |
| 7. `HR_MANAGER` | Assigned Org/Branches | **DENIED** | **DENIED** | **DENIED** (Salary Totals Summary Only) | **DENIED** | **DENIED** | Full Staff/Shift/Leave/Payroll Draft | Read HR Audit | **DENIED** |
| 8. `AUDITOR` | Entity / FY Read-Only | Read Only | Read Invoices/Receipts | Read Full Ledgers/TB/GST | **DENIED (Zero PII)** | Read Valuation/Assets | Read Payroll Totals Only | Full Read Only | **DENIED** |
| 9. `MEMBER` | Self (`userId`) Only | **DENIED** | Own Invoices/Sub Only | **DENIED** | **DENIED** | **DENIED** | **DENIED** | **DENIED** | Self Only (`workout`/`food`/`form`) |

> **Multi-Role Union & Escalation Rules:** A single user may hold multiple `OrgMembership` assignments across organizations or roles (e.g., `TRAINER` + `BRANCH_MANAGER`). Effective permissions equal the union of active non-revoked assignments inside the **explicitly authorized Organization + Branch context**. Users **cannot** promote themselves or grant permissions above their own level; only an authorized `OWNER` inside that Organization can grant `OWNER` or administrative roles.

---

## 2. Granular Permission Tokens (Phase 1 Implementation)

Implemented cleanly inside `forge-backend/src/owner/rbac/permissions.ts`:
- `ORG_READ`, `ORG_UPDATE`
- `BRANCH_CREATE`, `BRANCH_READ`, `BRANCH_UPDATE`
- `ROLE_ASSIGN`, `ROLE_REVOKE`
- `AUDIT_READ`
- `DASHBOARD_READ`
- **Phase 2 Accounting & Reporting Tokens:** `ACCOUNTING_READ`, `ACCOUNT_CREATE`, `ACCOUNT_UPDATE`, `JOURNAL_CREATE`, `JOURNAL_APPROVE`, `JOURNAL_POST`, `JOURNAL_REVERSE`, `OPENING_BALANCE_POST`, `REPORTS_READ`, `REPORT_EXPORT`, `FISCAL_PERIOD_LOCK`, `FISCAL_PERIOD_REOPEN` *(legacy `ACCOUNTING_WRITE` retained as alias/backward check where referenced)*
- `TRANSACTIONS_READ`, `MEMBERS_READ`, `BILLING_READ`, `BILLING_WRITE`, `CRM_READ`, `CRM_WRITE`, `INBOX_READ`, `INBOX_WRITE`, `AUTOMATION_READ`, `AUTOMATION_WRITE`, `PURCHASING_READ`, `PURCHASING_WRITE`, `INVENTORY_READ`, `INVENTORY_WRITE`, `EQUIPMENT_READ`, `EQUIPMENT_WRITE`, `HR_READ`, `HR_WRITE`, `PAYROLL_APPROVE`, `CHANNEL_CONFIG_READ`, `CHANNEL_CONFIG_WRITE`, `SETTINGS_READ`, `SETTINGS_WRITE`

---

## 3. Member Privacy Firewall & Space Isolation

- **Hard Isolation:** Existing individual pilot controllers (`WorkoutsController`, `LearnController` food logs, `FormController`, `ExercisesController` feedback) and `/space` (`SpaceController` + `SpaceGateway`) NEVER join `OrgMembership` Owner privileges to bypass `userId === req.user.userId`!
- Passing an `OWNER` JWT into `/api/v1/workouts/sessions`, `/api/v1/learn/food-logs`, or `/api/v1/form/sessions` returns ONLY that user's own personal workout/food records — never any gym member's private fitness records!
- Attempting to query another member's private records or `/api/v1/space/messages?peerId=<member>` without an authorized coach/member participant match returns `403` / empty isolated result cleanly, and Owner endpoints expose zero private workout/calorie/camera telemetry.
