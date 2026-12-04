# FORGE FITNESS Owner Phase 5 — CRM API & UI Architecture Guide

**Last Updated:** 2026-12-04  
**Scope:** Backend (`forge-backend/src/owner/crm/`), Owner Web Console (`forge-owner-web/`), Pocket Owner Mobile (`forge-app/`).  
**Feature Gates:** Protected behind `JwtAuthGuard`, `OwnerRbacGuard`, `@Phase2Only()`, and `@OwnerConsoleOnly()`. Default pilot `.env` keeps `ENABLE_PHASE2_WORKSPACES="false"`, `ENABLE_OWNER_CONSOLE="false"`, `ENABLE_OPENWA_LIVE="false"`, and `ENABLE_INSTAGRAM_LIVE="false"`.

---

## 1. Backend Module Organization (`forge-backend/src/owner/crm/`)

All Phase 5 CRM HTTP endpoints mount under `/owner/organizations/:orgId/crm/*` via `CrmController` (`crm.controller.ts`), wired into `OwnerModule` (`owner.module.ts`) with `40` class-validator DTOs in `crm.dto.ts`:

1. **`crm-pipelines.service.ts`**
   - Multi-stage pipelines & ordered stages (`moveLeadStage` using `formatLeadSummary` + `toMoney` for safe `BigInt` JSON serialization).
   - Saved views and configurable custom field definitions (`CrmCustomFieldDefinition`, `CrmSavedView`).
2. **`crm-contacts.service.ts`**
   - Contact 360 records, multi-channel `CrmContactMethod` rows, and household/corporate relationships.
   - Household-safe duplicate detection without automatic merging; human-approved `mergeContacts` and `mergeLeads`.
   - Consent and opt-out enforcement (`STOP` flag updates) plus SHA-256 idempotent RFC-4180 CSV import (`dryRun` preview + commit) and formula-injection-escaped CSV export.
3. **`crm-leads-deals.service.ts`**
   - Lead & Deal CRUD, stage progression, lost/disqualify/reopen flows, and unified activity timelines.
   - Round-robin, branch-scoped, and workload-based automatic assignment rules.
4. **`crm-tasks-trials.service.ts`**
   - Task management with `Overdue`, `Today`, and `Upcoming` operational queues.
   - Business-hours SLA engine and escalation handling driven by workspace SLA, business-hours, and assignment rules.
   - Trial bookings (`CrmTrialBooking`) checking trainer availability across both `CrmTrialBooking` and Phase 4 `TrainingAppointment` slots, issuing bounded temporary gym access passes.
5. **`crm-quotes-conversion.service.ts`**
   - Non-posting `CrmQuotation` management (`DISCOUNT_APPROVE` RBAC gate on discounted quotes; zero general-ledger entries created by quotations).
   - PDFKit `QUOTATION` generation (`pdf-generator.util.ts` widened `documentKind` to `'INVOICE' | 'PAYMENT RECEIPT' | 'QUOTATION'` with `PREPARED FOR` / `Valid Until` labels).
   - Idempotent `convertLead` workflow creating real `Customer`, membership/PT contract, invoice, and accounting entries cleanly through `ClientsPlansService`, `BillingService`, and `PtOperationsService` (`AR 1100`, `Bank 1020`, `Unearned 2110`, `Rev 4010`, `/finance/membership-plans`, `POST /finance/revenue-schedules/recognize`).
6. **`crm-comms-classification.service.ts` & `crm-classifier.util.ts`**
   - Simulated inbound ingestion (`OPENWA_MOCK`, `META_IG_MOCK`, `WEB_FORM`) explicitly tagged `isSimulated=true` and deduplicated by `(organizationId, provider, providerEventId)`.
   - Parses OpenWA `@c.us` / `@lid` identifiers and Instagram `@handle` formats cleanly.
   - Deterministic multilingual keyword classifier (`EN`, `TA`, `HI`, `Tanglish`) with confidence/rule-strength review queue, manual override, factual DB-backed draft replies, and automatic `STOP` consent opt-out.
7. **`crm-reports.service.ts`**
   - Funnel, Source ROI, Trial conversion, Staff SLA adherence, and Weighted Pipeline Forecast strictly isolated from accounting GL actuals (`periodRevenue`, Trial Balance, Balance Sheet).
8. **Dashboard KPI Integration (`owner-dashboard.controller.ts`)**
   - Publishes Phase 5 live workspace KPIs (`new_leads` -> `Open Leads`, `pending_follow_ups` -> `Pending Follow-Ups`, `phase: 5`).

---

## 2. Owner Web Console (`forge-owner-web/`)

- **Navigation & Shell (`lib/modules.ts`, `components/shell/OwnerShell.tsx`):**
  - Promoted `crm` module to Phase 5 (`isLive: true`, `activeInPhase1: true`) and updated shell status pill (`Business OS • Phase 5 CRM`).
- **Workspace UI (`app/owner/crm/page.tsx`, `lib/crm-api.ts`, `components/crm/CrmDrawersAndModals.tsx`, `components/crm/CrmCommsAndSettingsPanels.tsx`):**
  - Interactive workspaces: `Kanban`, `Leads`, `Contacts 360`, `Tasks & SLA`, `Trials`, `Quotations`, `Comms & Classifier`, `Reports`, and `Pipeline Config`.
  - Supports drag/stage transitions, CSV import (`dryRun` + commit) and safe export, quotation creation with PDF download, idempotent Lead-to-Member conversion, Light/Dark modes, and `390×844` responsive viewports.

---

## 3. Pocket Owner Mobile (`forge-app/`)

- **API Client (`forge-app/lib/services/api_client.dart`):** Added Phase 5 CRM API methods, `_orgPatch`, `_asMap`, and `fetchMembershipPlans`.
- **Pocket CRM Tab (`forge-app/lib/features/owner/pocket_crm_tab.dart`, `pocket_owner_shell.dart`):**
  - Wired `_buildCrmTab()` inside `PocketOwnerShell` providing `Today`, `Pipeline`, `Leads`, `Tasks`, and `Trials` views plus quick lead capture modals.
  - Renders `Messaging Boundary (OpenWA & IG)` transparency card whenever `channelsData != null` to preserve backward compatibility with Phase 1 fixtures.

---

## 4. Non-Negotiable Boundaries Preserved

- **No Fake Revenue or GL Contamination:** Quotations (`CrmQuotation`) and Weighted Pipeline Forecasts never create `JournalEntry` rows or inflate P&L / Balance Sheet metrics.
- **No Unconsented Live Messaging:** Real OpenWA & Instagram transport remain gated behind `ENABLE_OPENWA_LIVE=false` and `ENABLE_INSTAGRAM_LIVE=false`; all Phase 5 messaging tests operate against explicitly simulated `isSimulated=true` mock payloads.
- **No Unapproved Auto-Merges:** Shared household numbers flag duplicate candidates for human review rather than merging records silently.
