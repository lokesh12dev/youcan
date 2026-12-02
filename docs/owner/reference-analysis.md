# FORGE FITNESS Owner OS — External Reference Systems Analysis (Deliverable C)

> **Compliance Rule:** Every external open-source project below was analyzed for architecture, workflow patterns, and **exact licensing implications** before choosing our build strategy. No AGPLv3 or GPLv3 source code will be copied into FORGE FITNESS's proprietary codebase.

---

## 1. Summary Comparison Matrix

| System | Role in Benchmark | Stack | Verified License | Commercial Reuse Verdict | What FORGE Adopts (Concepts Only vs. Code) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **OpenWA** (`OpenWA copy/`, commit `7dd6b37eb`, `v0.34.0`) | WhatsApp Web Gateway | TypeScript, NestJS v11, TypeORM, BullMQ, Redis, `wwjs` + `baileys` | **MIT** | **DIRECT SERVICE DEPLOYMENT ALLOWED** (Isolated container + internal adapter) | Dual-engine session management, API key scoping, `SendPacingService` warm-up & cold-reachout caps, HMAC-SHA256 webhooks (`X-OpenWA-Signature`), `Idempotency-Key` protection, `UNKNOWN_OUTCOME` recovery semantics. |
| **Twenty CRM** (`twentyhq/twenty`) | Modern B2B CRM | TypeScript, NestJS, React, PostgreSQL, GraphQL | **AGPL-3.0** (+ Enterprise commercial features) | **CONCEPTS ONLY — DO NOT COPY SOURCE** (AGPL-3.0 requires releasing full server SaaS source over network use) | Typed custom objects, customizable Kanban stages (`Opportunity` / `Lead`), clean multi-tab Client 360 profile views, Timeline activity feed (messages + notes + tasks), Saved Views & Filters. |
| **Venti CRM** (`twentymobilecrm.luciosoft.com`) | Mobile CRM Companion for Twenty | Mobile app client for Twenty | Open-source Twenty mobile companion | **MOBILE UX CONCEPTS ONLY** | Fast mobile pipeline triage, swipe/tap quick-call & WhatsApp launch buttons, pocket card scanner / quick lead capture form, offline note queuing, compact bottom-sheet stage switcher. |
| **Frappe CRM** (`frappe/crm`) | Open-source Service & Sales CRM | Python (Frappe MIT core), Vue 3, MariaDB, Redis | **AGPL-3.0** (app) / MIT (Frappe Framework) | **CONCEPTS ONLY — DO NOT COPY SOURCE** | SLA countdown timers on leads, assignment rules (`Round Robin` / `Load Balanced`), multi-channel communication thread merged with status changes, Lead-to-Deal/Customer conversion audit trail. |
| **ERPNext** (`frappe/erpnext`) | Full Double-Entry Accounting, Inventory & Purchasing ERP | Python (Frappe MIT core), Vue 3, MariaDB, Redis | **GPL-3.0** | **GOLD-STANDARD DOMAIN CONCEPTS — CLEAN-ROOM REBUILD IN TYPESCRIPT** | Tree-structured Chart of Accounts (`Asset`, `Liability`, `Equity`, `Income`, `Expense`), immutable **GL Entry** table written exclusively on document `SUBMIT` and reversed cleanly on `CANCEL`, Period Closing Vouchers, Moving-Average Stock Ledger (`Stock Ledger Entry` + `Bin`), Three-way PO -> GRN -> Purchase Bill reconciliation, Cost Centers per Branch. |
| **Frappe HRMS** (`frappe/hrms`) | Attendance, Leave, Shifts, Payroll & Expense Claims | Python (Frappe), Vue 3, MariaDB | **GPL-3.0** | **CONCEPTS ONLY — CLEAN-ROOM REBUILD IN TYPESCRIPT** | Attendance Checkin logs paired with Shift Type grace periods, Leave Ledger allocation/accrual, Salary Structure components (`Earnings` / `Deductions`), Salary Slip generation -> batched Journal Entry payroll accrual & bank payout posting, Employee Expense Claim approval workflow. |

---

## 2. Deep Architectural Takeaways for FORGE Owner OS

### 2.1 Accounting Discipline Learned from ERPNext (Reimplemented Clean-Room in NestJS + Prisma/PostgreSQL)
1. **Documents vs. Ledgers Separation:** Operational documents (`Invoice`, `Payment`, `PurchaseBill`, `Expense`, `PayrollRun`, `AssetDepreciation`) hold business workflow state (`DRAFT -> SUBMITTED/POSTED -> PAID/PARTIAL -> VOIDED/REVERSED`). Users **never edit posted General Ledger rows directly**. Every financial mutation generates balanced debit = credit `JournalLine` entries referencing the source document ID.
2. **Accrual Membership Deferral:** Annual/quarterly gym plans collect upfront cash into **Bank/Cash** and credit **Unearned Membership Revenue (Liability 2110)**, then recognize revenue evenly monthly via scheduled automated **Revenue Recognition Journals** (`DR 2110 Unearned -> CR 4010 Membership Revenue`).
3. **Immutable Reversals & Period Locks:** Voiding or refunding a posted document generates a stamped **Credit Note** or **Reversal Journal** (`isReversal = true, reversesEntryId`), preserving GAAP/Ind-AS auditability.
4. **Branch as Accounting Dimension:** Every `JournalLine` carries `branchId` (optional/required on P&L accounts; tracked on Balance Sheet where transfer/inter-branch clearing accounts reconcile shared head-office payments).

### 2.2 CRM & Mobile Usability Learned from Twenty, Venti, & Frappe CRM
1. **Frictionless Mobile Quick Actions (Venti):** Gym owners operate from the gym floor, reception desk, or on the move. Pipeline cards need one-tap **Call**, **Open WhatsApp**, **Schedule Trial**, **Convert to Member**, and **Add Follow-up Note** without drilling 4 screens deep.
2. **Unified Activity Timeline (Twenty / Frappe CRM):** Keep CRM Lead / Member profiles unified with a reverse-chronological timeline merging: incoming WhatsApp/Instagram messages, outbound automated reminders, missed calls, trial bookings, invoices issued, and owner staff notes.
3. **Rule-Based Auto-Assignment & SLA Alerts:** New enquiries trigger a 15-minute `"First Response SLA"` badge; unworked leads surface automatically on the manager's Today Queue.

### 2.3 Messaging Gateway Discipline Learned from Local `OpenWA copy/`
1. **Browser-Engine vs. Socket-Engine Split:** `OpenWA` provides `whatsapp-web.js` (Puppeteer real browser, higher RAM ~300-500 MB/session, lower detection fingerprint) alongside `@whiskeysockets/baileys` (WebSocket direct protocol, lightweight ~30-80 MB, higher risk on cold/bulk outreach).
2. **Zero-Bypass Policy Enforcement in Adapter Layer:** Even though OpenWA includes optional built-in `AutomationRules` and `BulkMessageService`, FORGE must govern consent, opt-out (`STOP`), Indian IST quiet hours, cold-reachout caps, and template personalization **inside FORGE's central CRM/Automation engine**, sending single paced dispatches (`Idempotency-Key` stamped) through an internal adapter. This prevents duplicate sends, bypassed opt-outs, or WhatsApp number bans.

### 2.4 Why Hybrid Forking (Forking ERPNext/Twenty + Stitching) Is Rejected
- Stitching a Python/MariaDB ERPNext backend + TypeScript/React Twenty CRM + NestJS/Prisma FORGE Core + OpenWA TypeORM creates **3 database engines (SQLite/PostgreSQL + MariaDB), 2 backend languages (Python + TypeScript), split JWT/RBAC identity graphs, broken distributed transactions between invoices and memberships, and AGPLv3/GPLv3 legal exposure** if distributed or offered as commercial SaaS.
- Therefore, FORGE Owner OS adopts **clean-room TypeScript/NestJS domain modules inside `forge-backend/`** backed by a single **PostgreSQL** database, paired with **self-hosted MIT `OpenWA`** as an isolated sidecar microservice.
