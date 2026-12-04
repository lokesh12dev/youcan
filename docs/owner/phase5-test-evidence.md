# FORGE FITNESS Owner Phase 5 — Verification & Test Evidence Ledger

**Date:** 2026-12-03 / 2026-12-04  
**Scope:** Owner Phase 5 CRM (`5A`–`5F`): Contacts 360 & Relationships, Household-Safe Duplicate Handling & Human-Approved Merges, Multi-Stage Kanban Pipelines & Custom Views/Fields, Lead/Deal Auto-Assignment & Stage Transitions, Tasks & Business-Hours SLA Engine, Trainer-Conflict Trial Bookings, Non-Posting Quotations & PDFKit Export (`QUOTATION`), Simulated Inbound Comms (`OPENWA_MOCK` / `META_IG_MOCK` / `WEB_FORM`) & Multi-Language Classifier (`EN`/`TA`/`HI`/`Tanglish`), Funnel/ROI/Forecast Reports Isolated from GL Actuals, Idempotent GL Lead-to-Member Conversion (`1100`/`1020`/`2110`/`4010`), Unified Owner Web `/owner/crm` & Flutter `PocketCrmTab`.  
**Database Safety & Pilot Guardrails:** Verified strictly against isolated `forge_test` PostgreSQL (`127.0.0.1:5433`). Default `.env` preserves `PORT=3030`, `ENABLE_PHASE2_WORKSPACES="false"`, `ENABLE_OWNER_CONSOLE="false"`, `ENABLE_OPENWA_LIVE="false"`. `forge_dev` remained untouched (`users=3, orgs=1, exercises=4501, gyms=1713, journals=0, legacyLeads=3, crmContacts=0, crmPipelines=0, crmQuotations=0`).

---

## 1. Automated Command & Build Results

| Layer | Command | Latest Result | Notes |
| :--- | :--- | :--- | :--- |
| Prisma Schema, Backend Typecheck & Build | `npx prisma validate && ./node_modules/.bin/tsc --noEmit && npm run build` (`forge-backend/`) | **Exit 0** | Verified across `5A`/`5B` (`92f6a4f`), `5C`/`5D` (`7509482`), and `5E` (`2b68bcc`). |
| Backend Unit Tests | `npm test` (`forge-backend/`) | **4 suites, 18 tests PASS** (`9.889 s`) | Includes `6` new CRM unit tests in `forge-backend/src/owner/crm/crm.unit.spec.ts` (`bf1db70`). |
| Backend Isolated E2E (`forge_test`) | `npm run test:e2e` (`forge-backend/` against `forge_test`) | **9 suites, 27 tests PASS** (`26.598 s`) | Includes `forge-backend/test/owner-phase5-crm.e2e-spec.ts` plus full regression of Phases 1–4 & Stage 2 (`SINGLE_JE_LATENCY_MS: avg=15.34, max=17.15`). |
| Web Console Typecheck, Lint & Build | `cd forge-owner-web && npx tsc --noEmit && npm run lint && npm run build` | **Exit 0 (`37/37` routes)** | `0` TS errors, `0` ESLint errors, `1` pre-existing warning at `members/page.tsx:576` (`@next/next/no-img-element`); `/owner/crm` compiled (`15.5 kB / 138 kB`). |
| Web Interactive Playwright | `scripts/verify_phase5_crm_web.mjs` (`1440×920` Light/Dark + `390×844` Mobile) against `:3046`/`:3045` (`forge_test`) | **Exit 0 (`PHASE5_PLAYWRIGHT_PASS`)** | Captures `phase5_01_comms_simulator.png` through `phase5_08_overview_phase5_kpis.png`; verifies zero `390×844` horizontal overflow & Dark Mode. |
| Flutter Analyze & Tests | `cd forge-app && flutter analyze && flutter test -j 1` | **Analyze: No issues found! (`4.0s`); `00:47 +26: All tests passed!`** | Includes new `forge-app/test/owner_phase5_crm_test.dart` while keeping `owner_phase1_pocket_test.dart` & all prior regression tests green. |
| Android `Pixel_8` QA & Pilot APK Restore | `scripts/verify_pixel8_phase5.mjs` on `emulator-5554`, then default pilot `flutter build apk --debug` | **`PIXEL8_PHASE5_ALL_PASSED`**; default APK rebuilt (`12.7s`, `Success`) | QA APK built (`18.7s`), captured `emu_p5_01`–`emu_p5_05`, then restored clean default pilot APK (`ENABLE_*` disabled). |
| Native iOS `.ipa` Build | `xcodebuild` / `pod` | **Intentionally Deferred** | Requires full Xcode / CocoaPods beyond host setup. |

---

## 2. Backend CRM E2E & Accounting Proof (`owner-phase5-crm.e2e-spec.ts`)

1. **Scenario A — Section 9 Lead-to-Member Accounting Lifecycle (`₹6,000` 3-Month Deferred Plan):**
   - Verified 7-step flow from inbound lead capture -> quotation creation (`CrmQuotation`, zero GL impact) -> idempotent `convertLead` -> invoice creation -> payment settlement -> revenue recognition via `POST /finance/revenue-schedules/recognize` (`{ upToDate }`) across `AR 1100`, `Bank 1020`, `Unearned 2110`, and `Rev 4010`.
   - Verified PDFKit quotation PDF binary (`QUOTATION`, `PREPARED FOR`, `Valid Until` labels) extracted cleanly via child `execFileSync` `pdf-parse` script without CommonJS/ESM loader issues.
   - Live browser QA ledger state (`phase5_ui_state.json` after Playwright E2E) verified:
     - `tbBalanced: true` (`tbDebit: "6000.00"`, `tbCredit: "6000.00"`)
     - `bsBalanced: true` (`bsAssets: "6000.00"`, `bsLiabilitiesEquity: "6000.00"`)
     - `₹2,000.00` period earned revenue + `₹4,000.00` remaining deferred liability on `2110`.
2. **Scenario B — Security, Household Safety, Governance & Classifier Isolation:**
   - **Household-Safe Duplicate Protection:** Shared phone across distinct contacts triggers duplicate warnings without automatic merging; `mergeContacts` and `mergeLeads` require explicit human approval and RBAC authorization.
   - **Discount Approval Gate:** Discounted quotations honor `DISCOUNT_APPROVE` role gating.
   - **Trial Booking Conflict Protection:** Checks both `CrmTrialBooking` and `TrainingAppointment` slots to prevent trainer double-booking and issues bounded temporary passes.
   - **Simulated Inbound & Consent Handling:** Parses `@c.us` / `@lid` / IG handles, enforces `(organizationId, provider, providerEventId)` deduplication, flags `isSimulated=true`, handles `STOP` consent opt-out, routes ambiguous/multi-language (`EN`/`TA`/`HI`/`Tanglish`) leads to review queue with manual override, and supports round-robin (`RR`) assignment.
   - **CSV Safety & Tenant/Branch Isolation:** Enforces SHA-256 idempotent RFC-4180 CSV import with `dryRun`, formula-injection escaping on CSV export, and strict cross-organization / cross-branch / role RBAC isolation.

---

## 3. Web Playwright & Android `Pixel_8` Visual Evidence

- **Web Playwright (`scripts/verify_phase5_crm_web.mjs` -> `PHASE5_PLAYWRIGHT_PASS`):**
  - `phase5_01_comms_simulator.png` — Simulated inbound ingestion & classifier workbench
  - `phase5_02_kanban_board.png` — Multi-stage CRM pipeline Kanban board
  - `phase5_03_trials_and_tasks.png` — Tasks & business-hours SLA queues + trial bookings
  - `phase5_04_quotations_pdf.png` — Non-posting quotations & PDFKit download
  - `phase5_05_crm_reports.png` — CRM Funnel, Source ROI, Staff SLA & Weighted Forecast (isolated from GL actuals)
  - `phase5_06_kanban_dark.png` — Dark Mode pipeline verification
  - `phase5_07_mobile_390x844_crm.png` — Responsive `390×844` mobile layout (zero horizontal overflow)
  - `phase5_08_overview_phase5_kpis.png` — Owner Overview showing live `Open Leads` & `Pending Follow-Ups` (`phase: 5`)
- **Android `Pixel_8` (`scripts/verify_pixel8_phase5.mjs` -> `PIXEL8_PHASE5_ALL_PASSED`):**
  - `emu_p5_01_owner_overview.png` — Pocket Owner overview
  - `emu_p5_02_owner_finance.png` — Pocket Owner Finance tab
  - `emu_p5_03_pocket_crm.png` — Pocket CRM tab (`Today`, `Pipeline`, `Leads`, `Tasks`, `Trials` + `Messaging Boundary (OpenWA & IG)` card)
  - `emu_p5_04_crm_lead_created.png` — End-to-end mobile lead capture in `PocketCrmTab`
  - `emu_p5_05_member_regression.png` — Member experience regression check untouched

---

## 4. Cleanup & Post-QA Workspace Verification

- Stopped temporary QA web/backend processes on `:3045` (`PID 62271`) and `:3046` (`PID 62308`) -> `QA_PORTS_CLEAN`.
- Default `.env` verified untouched (`PORT=3030`, `ENABLE_PHASE2_WORKSPACES="false"`, `ENABLE_OWNER_CONSOLE="false"`, `ENABLE_OPENWA_LIVE="false"`).
- `forge_dev` verified completely untouched (`users=3, orgs=1, exercises=4501, gyms=1713, journals=0, legacyLeads=3, crmContacts=0, crmPipelines=0, crmQuotations=0`).
- **Remaining Documented Scope Boundaries:** Live OpenWA WhatsApp webhook/sending transport waits for Phase 6 activation review (`isSimulated=true` mock ingestion in Phase 5); Instagram Graph integration remains separated cleanly into **Phase 7** (`ENABLE_INSTAGRAM_LIVE="false"`); native iOS `.ipa` build deferred for Xcode/CocoaPods; `members/page.tsx:576` retains 1 pre-existing `@next/next/no-img-element` ESLint warning.
