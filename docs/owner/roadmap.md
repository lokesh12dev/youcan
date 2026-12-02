# FORGE FITNESS Owner OS — Gated Roadmap, Gate Reconciliation & Phase 1 Boundary (Corrected)

> **Authoritative Alignment:** Reconciles all 5 approved/conditional architectural gates (`Gate 1 Postgres`, `Gate 2 Dual UI`, `Gate 3 OpenWA`, `Gate 4 Pilot Coexistence`, `Gate 5 Payments & Instagram`) across Phases 1–11.  
> **Active Execution Scope:** **Owner Phase 1 ONLY** (`Organization -> LegalEntity -> Branch`, 9-role RBAC + Privacy Firewall, PostgreSQL 16 Docker Compose + `forge_test`, SQLite->Postgres non-destructive migration + verification, Next.js Owner Console foundation, Flutter Pocket Owner 5-tab foundation, OpenWA provider abstraction & mock contract, Audit Log & Owner Dashboard Honest Empty/Unconfigured States).

---

## 1. Reconciled Phase Numbering (Payments = Phase 3, Instagram = Phase 6)

| Phase | Scope & Module Boundaries | Reconciled Gate Integrations | Exit Criterion |
| :--- | :--- | :--- | :--- |
| **Phase 0** | **Discovery, Documentation & Gate Approvals** *(Completed & Corrected)* | Reconciled Gate 1–5 specs, BigInt/Decimal rules, household duplicate rules, legacy audit | Approved to start Phase 1 |
| **Phase 1** | **Infrastructure, PostgreSQL, Org/Branch, RBAC, Privacy, UI Shells & OpenWA Boundary** *(ACTIVE)* | **Gate 1:** PostgreSQL 16 + `forge_test` + verified SQLite data migration & rollback<br/>**Gate 2:** Next.js Owner Console + Flutter Pocket Owner 5 tabs<br/>**Gate 3:** `OpenWA` provider abstraction + config + mock contract (NO live WhatsApp)<br/>**Gate 4:** `ENABLE_PHASE2_WORKSPACES=false` default preserved | All Phase 1 Acceptance Criteria (`1–17`) pass with screenshots & E2E proof |
| **Phase 2** | **Double-Entry Accounting Engine Core** | COA seeder, `JournalEntry`/`JournalLine` (`BigInt` + `Decimal`), Period Lock, Trial Balance, P&L, Balance Sheet, Cash Flow, Reversals | Reconciled Accounting Test Suite (`DR == CR`) passes |
| **Phase 3** | **Memberships, GST Billing, Accruals, Debt Center & Payment Adapters** *(Gate 5 Payments)* | **Gate 5 (Payments):** Cash/Bank/Manual verification + dynamic `upi://pay` QR (never marks paid on QR gen alone!) + **Razorpay-ready webhook adapter & reconciliation**; Deferred Revenue schedules | Exact 9 billing/tax/accrual/refund/partial-pay cases verified |
| **Phase 4** | **Purchasing, Moving-Avg Inventory & Fixed Equipment** | Vendors, 3-way PO->GRN->Bill, Stock Ledger (`Decimal`), Equipment AMC & Depreciation | Zero negative-stock concurrency + 3-way match E2E pass |
| **Phase 5** | **CRM Pipeline, Household-Safe Duplicate Resolution & Automation Rules** | Multi-member household phone support + Duplicate Merge workflow, Kanban, Rule/Intent Classifier, SLA schedules | Idempotent lead conversion & merge integrity pass |
| **Phase 6** | **Live/Sandbox Messaging: OpenWA Adapter, Meta Instagram Graph API & Unified Inbox** *(Gate 3 & Gate 5 IG)* | **Gate 3:** Live OpenWA `wwjs`/configurable provider with consent/`STOP`/breaker/`UNKNOWN_OUTCOME`<br/>**Gate 5 (Instagram):** Official Meta Graph API adapter + Sandbox Simulator (`24h` window) — never via OpenWA | Webhook HMAC + Opt-out + Quiet Hours + Sandbox IG E2E pass |
| **Phase 7** | **HRMS, Shifts, Attendance, Trainer Commissions & Payroll** | Staff rosters, Attendance punches, Leave ledger, PT Commission & clawback, Payroll JE + Payslip PDF | Payroll posting & commission clawback tests pass |
| **Phase 8** | **Full Desktop Finance/ERP/HRMS Console Workflows** | Full Account Ledger, Split-pane Bank Recon CSV, Stock grids, Approval Queue, Payroll screens in Next.js | Playwright desktop E2E + responsive checks pass |
| **Phase 9** | **Full Pocket Owner Floor Workflows (`forge-app/`)** | Mobile check-in scanner, quick POS/expense capture, Kanban swipe, Inbox mobile threads | `390×844` widget & integration suites pass |
| **Phase 10** | **BI Unit Economics & Competitor Benchmark** | MRR/LTV/CAC/Churn reconciled to GL (`INSUFFICIENT DATA` when invalid) + cited read-only Chennai `GymsController` benchmark | KPI GL reconciliation verified |
| **Phase 11** | **Controlled Pilot Soak & Hardening** | 1-branch pilot parallel check, OpenWA RAM/resource telemetry check, backup/restore drill | 30-day zero ledger variance soak passes |
