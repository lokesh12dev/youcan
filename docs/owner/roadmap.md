# FORGE FITNESS Owner OS — Authoritative Phased Roadmap (Authoritative Phase 0–11)

> **Pilot Guardrail:** Keep `ENABLE_PHASE2_WORKSPACES=false`, `ENABLE_OWNER_CONSOLE=false`, `ENABLE_OPENWA_LIVE=false`, and `ENABLE_INSTAGRAM_LIVE=false` in default `.env` until pilot promotion.  
> **Completed Stages:** Owner Phase 0 (Discovery & Architecture), Owner Phase 1 (PostgreSQL 16 + Org/Branch + 9-Role RBAC + Privacy Firewall + Shells), Owner Phase 2 (Double-Entry Accounting Core + Immutability Triggers + BFF HttpOnly Security), Owner Phase 3 (3A Banking & Debt Ops, 3B Clients/Billing/Payments/PDF/UPI QR/RevRec, 3C Unified Console + Pocket Owner + Verification), Owner Phase 4 (4A Membership Lifecycle State Machine, 4B Access Tokens/QR/Attendance/Occupancy, 4C Trainer Scheduling & PT Deferred Accounting `2110 -> 4020`, 4D Member Portal & Invites, 4E Consent-Gated Reminder Prep + Web/Pocket Verification), Owner Phase 5 (CRM, Contacts 360, Pipelines, Tasks/SLA, Trials, Quotations & GL Lead Conversion), Owner Phase 6 (OpenWA Integration & Provider Matrix, Business Inbox, E-Billing PDFs, EN/TA Templates, Durable Outbox & UNKNOWN Reconciliation, Multilingual STOP Shield, Eligible Campaigns & Automation Workflows A–E).

---

## Authoritative Phase Structure

| Phase | Scope & Deliverables | Milestone Gate |
| :--- | :--- | :--- |
| **Phase 0** *(Done)* | Discovery and Architecture | Verified |
| **Phase 1** *(Done)* | Owner Foundation, PostgreSQL 16 Docker & Permissions | Verified |
| **Phase 2** *(Done + Pre-Flight Hardened)* | Double-Entry Accounting Core (`46` COA accounts, SQL immutability/deferred triggers, Fiscal Periods, Opening Balances, 6 Reports, BFF `HttpOnly` Auth) | Verified |
| **Phase 3** *(Done + Gate 4.1–4.5 Hardened)* | Financial Operations, Banking & Split-Pane Recon, Debt Center (`AR`/`AP`/`Loans`), Expenses & Budgets, Profit Tracker, Basic Membership Billing, GST Invoices, Payments, Credit Notes/Refunds, Binary PDFs & UPI Requests | Verified |
| **Phase 4** *(Done)* | **Advanced Membership Lifecycle, Attendance, Personal Training Operations & Member Membership Portal** (Lifecycle State Machine, Renewals, Freezes/Unfreezes, Extensions, Upgrades/Downgrades, Cancellation, Access Control, Digital Membership Card, QR/Manual Attendance & Honest Occupancy, Trainer Assignment, PT Packages & Auditable Session-Credit Ledger + Accounting, Member Portal & Invitations, Phase 6 Reminder Preparation) | Verified |
| **Phase 5** *(Done)* | **CRM, Contacts 360, Multi-Stage Kanban Pipelines, Tasks & SLA, Trial Bookings, Non-Posting Quotations, Simulated Multi-Language Triage & GL Lead-to-Member Conversion** (`5A`–`5F`) | Verified |
| **Phase 6** *(Done)* | **OpenWA, Business Inbox, Electronic Billing & Communication Automation** (`0009`, Provider Adapter + Capability Matrix, HMAC Webhooks, Business Inbox, `Send to WhatsApp` E-Billing w/ Zero GL Mutation, Household `409` Guard, Reminder Cancellation Hooks, `EN`/`TA` Templates, Durable Queue + `UNKNOWN` Reconciliation, Multilingual `STOP` Shield, Eligible Campaigns, Workflows A–E, Socket.IO `/owner-comms` + Polling, Web `/owner/inbox` & Flutter `PocketInboxPanel`; live WhatsApp gated behind `ENABLE_OPENWA_LIVE=false`) | Verified |
| **Phase 7** *(Next)* | Instagram Integration & Unified Business Inbox | Planned |
| **Phase 8** | Purchasing (`PO -> GRN -> Bill`), Moving-Avg Inventory, Warehouse Management, Equipment Capitalization & Fixed Asset Depreciation | Planned |
| **Phase 9** | HRMS, Attendance Punches, Payroll & Trainer Commissions Settlement | Planned |
| **Phase 10** | Advanced Business Intelligence & Competitor Analysis | Planned |
| **Phase 11** | Production Hardening | Planned |
