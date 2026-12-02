# FORGE FITNESS Owner OS — Phase 1 API Contract Specification (`/api/v1/owner/*`)

All Owner APIs sit under global prefix `/api/v1` and pass sequentially through `RateLimitGuard -> JwtAuthGuard -> PilotFeatureGuard (@Phase2Only) -> OwnerRbacGuard`. Request body `userId`/`ownerId` fields are ignored; identity derives strictly from verified JWT `sub`.

## 1. Context & Workspaces
- `GET /api/v1/owner/context` *(Authenticated + Any `OrgMembership` across any role)*
  - Returns `{ organizations: [...], activeOrgId, branches: [...], activeBranchId, permissions: string[], roles: string[], legalEntities: [...] }`.
- `POST /api/v1/owner/organizations` *(Authenticated User holding OWNER bootstrap privilege or authorized org creator — existing PILOT `CLIENT` cannot promote to global admin via self-assign on existing orgs; creating a NEW org creates `OWNER` of THAT new org only when `ENABLE_PHASE2_WORKSPACES=true` and user holds allowed role or initial bootstrap onboarding!)*
  - Wait — let's double-check Section 5 requirement cleanly: **"A user must not be able to promote themselves to Owner."**
  - Crucial security rule! An ordinary `CLIENT` or `TRAINER` or `ACCOUNTANT` calling `POST /api/v1/owner/organizations` or `/roles` MUST NOT be allowed to self-promote to `OWNER`! Only an account already granted server-side `User.role === 'OWNER'` (or authorized existing `OWNER`) can create/administer `Organization`s or grant roles! Let's document and enforce that strictly!
- `PATCH /api/v1/owner/organizations/:orgId` (`ORG_UPDATE` + Org member check)
- `GET /api/v1/owner/organizations/:orgId/legal-entities` (`ORG_READ`)
- `POST /api/v1/owner/organizations/:orgId/legal-entities` (`ORG_UPDATE`)
- `GET /api/v1/owner/organizations/:orgId/branches` (`BRANCH_READ`)
- `POST /api/v1/owner/organizations/:orgId/branches` (`BRANCH_CREATE`)
- `PATCH /api/v1/owner/organizations/:orgId/branches/:branchId` (`BRANCH_UPDATE`)

## 2. RBAC Role Assignments & Permissions Matrix
- `GET /api/v1/owner/rbac/matrix` (`ORG_READ`) -> Canonical 9-role -> permission matrix.
- `GET /api/v1/owner/organizations/:orgId/memberships` (`ROLE_ASSIGN` or `HR_READ`)
- `POST /api/v1/owner/organizations/:orgId/memberships` (`ROLE_ASSIGN` — **OWNER only**, assigns `User` by email/id to a Role + Scope `ALL_BRANCHES | SELECTED_BRANCHES`, prevents self-escalation `403`, logs `AuditLog`)
- `DELETE /api/v1/owner/organizations/:orgId/memberships/:membershipId` (`ROLE_REVOKE` — blocks revoking the last active `OWNER` of an Organization `409`!)

## 3. Owner Overview Dashboard (Honest Unconfigured States in Phase 1)
- `GET /api/v1/owner/organizations/:orgId/overview?branchId=...` (`DASHBOARD_READ` + verified branch scope)
  - Returns strictly **real DB counts** for `activeBranchesCount`, `staffAssignedCount`, `directoryBenchmarkCount` alongside **explicitly unconfigured** statuses (`status: "UNCONFIGURED"`, `reason: "Requires Phase 2 Double-Entry Accounting / Phase 3 Billing / Phase 5 CRM"`) for Cash Available, Bank Balance, Monthly Revenue, Monthly Expenses, Net Profit, Receivables, Payables, Active/New/Expiring Members, New Leads, Follow-ups, Low Inventory, Payroll! **Zero fabricated numbers.**

## 4. Audit Trail & Messaging Boundary Config
- `GET /api/v1/owner/organizations/:orgId/audit-logs?branchId=&action=&limit=&cursor=` (`AUDIT_READ` — `OWNER` / `AUDITOR` / scoped `BRANCH_MANAGER`)
- `GET /api/v1/owner/organizations/:orgId/messaging/channels` (`CHANNEL_CONFIG_READ`) -> Returns WhatsApp OpenWA boundary status & Instagram sandbox status (secrets redacted/never returned; live sending `liveEnabled: false` in Phase 1).
- `PATCH /api/v1/owner/organizations/:orgId/messaging/channels/:branchId` (`CHANNEL_CONFIG_WRITE`) -> Update consent settings, emergency `messagingPaused` toggle, engine config (`whatsapp-web.js` / `baileys` abstraction) without enabling live campaign sending in Phase 1.
- `POST /api/v1/owner/organizations/:orgId/messaging/mock-probe` (`CHANNEL_CONFIG_WRITE`) -> Runs server-side mock provider verification contract test (Phase 1 safe integration verification).

## 5. Standard Response & BigInt Money DTO Envelope
Monetary fields (introduced Phase 2+, defined contractually in Phase 1 utilities): `{ amountPaise: number, amountDecimal: string, currency: string }`.
