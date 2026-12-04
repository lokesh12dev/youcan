# FORGE FITNESS Owner Phase 6 — Verification & Test Evidence Ledger

**Date:** 2026-12-04  
**Scope:** Owner Phase 6 (`6A`–`6F`) — OpenWA v0.34.0 / v0.33.0 discovery & adapter, `0009_owner_phase6_communication_automation` (`25` models), `@Public()` HMAC webhook receiver, Business Inbox, E-Billing (`Send to WhatsApp`) with zero GL mutation, household `409` confirmation, partial/full payment & membership/PT reminder cancellation hooks, `EN`/`TA` templates, durable PostgreSQL queue & `UNKNOWN` reconciliation, multilingual `STOP` opt-out + CSV reimport preservation, targeted campaigns, Automation Workflows A–E (`DRY_RUN`), Socket.IO `/owner-comms` + polling, Web `/owner/inbox`, and Flutter `PocketInboxPanel`.  
**Database Safety & Pilot Guardrails:** All E2E, Playwright, and `Pixel_8` checks executed strictly against isolated `forge_test` PostgreSQL (`127.0.0.1:5433`). Default `forge-backend/.env` preserves `PORT=3030`, `ENABLE_PHASE2_WORKSPACES="false"`, `ENABLE_OWNER_CONSOLE="false"`, `ENABLE_OPENWA_LIVE="false"`, and `OPENWA_BASE_URL="http://localhost:3001"` (plus `ENABLE_INSTAGRAM_LIVE="false"` in test/runtime guards). `forge_dev` applied migration `0009` cleanly with zero test records (`3|1|0|0|0|0|4501|1713`).

---

## 1. Automated Command & Build Results (Latest Post-Edit Run)

| Layer | Command | Latest Result | Notes |
| :--- | :--- | :--- | :--- |
| Prisma Validate & Migrate Status | `npx prisma validate && ./node_modules/.bin/prisma migrate status` (both `forge_dev` & `forge_test`) | **Exit 0 (`9 migrations`, up to date)** | `0009_owner_phase6_communication_automation` applied cleanly to both databases (`25` new tables). |
| Backend Typecheck & Build | `./node_modules/.bin/tsc --noEmit && npm run build` (`forge-backend/`) | **Exit 0** | Zero TypeScript or NestJS build errors. |
| Backend Unit Tests | `npm test` (`forge-backend/`) | **5 suites, 25 tests PASS** (`18.67 s`) | Includes `7` unit tests in `src/owner/communication/communication.unit.spec.ts` + CRM, Finance PDF/QR, Owner Phase 1, and Money helpers. |
| Backend Isolated E2E (`forge_test`) | `npm run test:e2e` (`forge-backend/` against `forge_test`) | **10 suites, 33 tests PASS** (`39.018 s`) | Includes `6` comprehensive Phase 6 scenarios A–K (`test/owner-phase6-comms.e2e-spec.ts`) plus full Stage 2 & Owner Phases 1–5 regression (`SINGLE_JE_LATENCY_MS: avg=19.37, max=21.34`). |
| Web Console Typecheck, Lint & Build | `cd forge-owner-web && npx tsc --noEmit && npm run lint && npm run build` | **Exit 0 (`38/38` routes)** | `0` TS errors, `0` ESLint errors, `1` pre-existing warning at `members/page.tsx:576` (`@next/next/no-img-element`); `/owner/inbox` compiled (`17.5 kB / 141 kB`). |
| Web Interactive Playwright | `scripts/verify_phase6_comms_web.mjs` (`1440×920` Light/Dark + `390×844` Mobile) against `:3046`/`:3045` (`forge_test`) | **Exit 0 (`PHASE6_PLAYWRIGHT_PASS`)** | Captures `phase6_01`–`phase6_09`; `0` console errors, `0` page errors, `0` HTTP `5xx`, `0` horizontal overflow at `390×844`, balanced ledger. |
| Flutter Analyze & Tests | `cd forge-app && flutter analyze && flutter test -j 1` | **Analyze: No issues found! (`4.5 s`); `00:52 +27: All tests passed!`** | Includes `forge-app/test/owner_phase6_comms_test.dart` (`390×844` Inbox, reply, internal note & e-bill sheet) + full Phases 1–5 & Stage 1–2 regression. |
| Android `Pixel_8` QA & Pilot APK Restore | `scripts/verify_pixel8_phase6.mjs` on `emulator-5554`, then default `flutter build apk --debug` | **`PIXEL8_PHASE6_ALL_PASSED`**; default APK rebuilt (`34.5 s`, `Success`) | QA APK built (`12.6 s`–`28.4 s`), verified live Overview, Inbox, reply, `Send INV-000001 PDF` modal & 5-tab Member regression (`emu_p6_01`–`05`), then restored clean pilot APK (`ENABLE_*` disabled). |
| Native iOS `.ipa` Build | `xcodebuild` / `pod` | **Intentionally Deferred** | Requires full Xcode / CocoaPods beyond current host toolchain. |

---

## 2. Backend Scenarios Verified (`test/owner-phase6-comms.e2e-spec.ts` & `communication.unit.spec.ts`)

1. **Scenario A — Multi-Account Channels, Capability Matrix, Phase 7 Guard & Cross-Account Dedup:** Verified runtime safety flags (`openWaLiveEnabled=false`, `instagramLiveEnabled=false`), WWJS vs Baileys vs Mock capability matrix, HTTP `409` rejection of Instagram channels inside Phase 6, multi-branch channel routing, and independent thread dedup when identical `providerEventId` arrives on distinct channels.
2. **Scenario B — Section 9 ₹6,000 Lifecycle + E-Billing + Zero GL + Payment Cancellation Hooks:** Verified inbound enquiry -> inbox internal note & private attachment -> quotation -> convert to `INV-000001` (`₹6,000.00`) -> `Send to WhatsApp` PDF (`0` GL mutations) -> partial payment (`₹4,000.00`) cancelling stale ₹6,000 reminder jobs -> final payment (`₹2,000.00`) closing open reminders -> `POST /finance/revenue-schedules/recognize` (`₹2,000.00` earned, `₹4,000.00` deferred `2110`).
3. **Scenario C — Household Shared-Phone Protection:** Distinct household contacts sharing one phone return `householdConflict` on preview and `409 HOUSEHOLD_PHONE_AMBIGUITY` on direct send until explicit recipient confirmation.
4. **Scenarios D, E & F — Versioned `EN`/`TA` Templates, Multilingual `STOP` Carryover & Eligible Campaigns:** Verified template placeholder validation/versioning, English/Tamil/Tanglish/Hindi opt-out detection persisting across CSV re-imports and lead recreation, and campaign audience dry-run exclusion + future scheduling (`scheduledAt`).
5. **Scenarios G, H & I — `UNKNOWN` Timeout Reconciliation, Automation Workflows A–E & Emergency Pause:** Verified timeout outcomes moving to `UNKNOWN_REVIEW` without unsafe auto-resends until operator reconciliation, Workflow Test Mode (`DRY_RUN`, zero sends), dedup loop guard, and Global Emergency Pause halting queued external sends.
6. **Scenarios J & K — `@Public()` OpenWA Webhook HMAC, `@lid` Identity, Events Polling & Isolation:** Verified rawBody `X-OpenWA-Signature` HMAC verification, `@lid` sender preservation, `/events/since` polling, strict cross-org isolation, Member `/space` firewall, and `403` RBAC enforcement.

---

## 3. Financial Reconciliation, Web Playwright & Android `Pixel_8` Visual Evidence

- **Isolated `forge_test` Ledger Verification (`phase6_ui_state.json` after full Playwright e-billing & RevRec flow):**
  - `tbBalanced: true` (`tbDebit: "6000.00"`, `tbCredit: "6000.00"`)
  - `bsBalanced: true` (`bsAssets: "6000.00"`, `bsLiabilitiesEquity: "6000.00"`)
- **Web Playwright Screenshots (`scripts/verify_phase6_comms_web.mjs` -> `PHASE6_PLAYWRIGHT_PASS`):**
  - `phase6_01_channels_openwa.png` — Channels & OpenWA Connection Center (`Gateway UP (OpenWA)`, `Primary WhatsApp Mock Desk CONNECTED`, capability matrix, `OPENWA LIVE DISABLED`, `Instagram Graph: Phase 7 Deferred`)
  - `phase6_02_inbox_3col_desktop.png` — Desktop 3-column Business Inbox (Thread list, Internal Team Note, Delivered reply, Linked CRM Lead `LD-000001`)
  - `phase6_03_sales_send_whatsapp_modal.png` — `/owner/sales` `Send INV-000001 to WhatsApp` modal (`Official PDFKit E-Bill • Zero Accounting Journal Mutation`)
  - `phase6_04_templates_versions.png` — 9 `APPROVED` Versioned `EN` & `TA` Message Templates
  - `phase6_05_campaigns_eligible.png` — Campaign Audience Suppression Preview (`SUPPRESSED_NO_CONSENT` / STOP shield)
  - `phase6_06_workflows_test_mode.png` — Workflows A–E & Dry-Run Execution Trace (`Zero Real Messages Sent • Conditions Matched: true`)
  - `phase6_07_queue_consent_sla_dark.png` — Dark Mode SLA Analytics, Durable Outbox Queue & Multilingual `STOP` (`OPT_OUT_CLEAR`)
  - `phase6_08_mobile_390x844_inbox.png` — Mobile `390×844` Business Inbox (`0` horizontal overflow, truncated thread card)
  - `phase6_09_overview_phase6_kpis.png` — Owner Overview with live Phase 6 KPIs (`Unread Inbox Messages`, `Bank Balance ₹6,000.00`, `Monthly Revenue ₹2,000.00`, `Net Profit ₹2,000.00`, `Pending Follow-Ups 1`)
- **Android `Pixel_8` Emulator Screenshots (`scripts/verify_pixel8_phase6.mjs` -> `PIXEL8_PHASE6_ALL_PASSED`):**
  - `emu_p6_01_owner_overview.png` — Pocket Owner Overview (`INR 6000.00` Bank Balance, `INR 2000.00` Monthly Revenue)
  - `emu_p6_02_pocket_inbox.png` — Pocket Owner CRM `Inbox` chip & live `Karthik Rajan` `MOCK` thread card
  - `emu_p6_03_inbox_thread_reply.png` — Mobile thread sheet showing `INTERNAL NOTE`, `DELIVERED` history, mobile reply `PROVIDER_ACCEPTED`, and `Send INV-000001 PDF` quick action
  - `emu_p6_04_send_whatsapp_doc.png` — Native `Send INV-000001 to WhatsApp` bottom sheet (`Zero GL Impact`, live paid/balance preview, `Queue & Send PDF to WhatsApp`)
  - `emu_p6_05_member_regression.png` — Clean 5-tab Member regression (`Home`, `Exercises`, `Learn`, `Inbox`, `Settings`)

---

## 4. Post-QA Teardown & Redacted QA Accounts

- **Temporary QA Daemons & Ports:** `:3045` (QA backend) and `:3046` (QA Next.js) stopped cleanly; verified via `lsof -i :3045 -i :3046` (`QA_PORTS_CLEAN`).
- **`forge_dev` Cleanliness Verified:** `User=3 | Organization=1 | JournalEntry=0 | CrmContact=0 | ChannelAccount=0 | BusinessConversation=0 | Exercise=4501 | Gym=1713`.
- **Redacted Ephemeral `forge_test` QA Seed Accounts:** `owner_p6qa_*@forge.test` (`OWNER`) and `member_p6qa_*@forge.test` (`CLIENT`) used only inside isolated `forge_test` (`***redacted***` credentials).
- **Deferred Boundaries Unchanged:** `ENABLE_OPENWA_LIVE="false"` (requires operator activation & compliance review), Instagram integration deferred to Phase 7 (`ENABLE_INSTAGRAM_LIVE="false"`), Phases 8–11 deferred per roadmap, and native iOS `.ipa` deferred for full Xcode/CocoaPods.
