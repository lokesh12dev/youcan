# FORGE FITNESS Owner Phase 4 — Verification & Test Evidence Ledger

**Date:** 2026-12-03  
**Scope:** Phase 3 Pre-Flight Hardening (`4.1`–`4.5`) & Phase 4 (`4A` Membership Lifecycle State Machine, `4B` Access Tokens/QR/Manual Check-In & Occupancy, `4C` Trainer Scheduling & PT Deferred Accounting `2110 -> 4020`, `4D` Member Portal & Single-Use Invites, `4E` Consent-Gated Reminder Automation Prep + Unified Web & Pocket Owner UI)  
**Database Safety:** Verified strictly against isolated `forge_test` PostgreSQL (`127.0.0.1:5433`). `forge_dev` remained completely untouched (`users=3, orgs=1, exercises=4501, gyms=1713, journals=0, invoices=0, customers=0, access_tokens=0, pt_contracts=0`).

---

## 1. Automated Command & Build Results

| Layer | Command | Latest Result | Notes |
| :--- | :--- | :--- | :--- |
| Prisma Schema & Migrations | `npx prisma validate` & `npx prisma migrate status` (`forge_dev` & `forge_test`) | **Schema valid; 8 migrations up to date** | Includes Phase 4 `0006_owner_phase4_memberships_pt_portal`, Phase 4 QR single-use hardening `0007_phase4_preflight_qr_hardening`, plus pre-existing unwired Phase 5 prep migration `0008_owner_phase5_crm` preserved on disk without enabling Phase 5 modules. |
| Backend Typecheck & Build | `./node_modules/.bin/tsc --noEmit && npm run build` (`forge-backend/`) | **Exit 0** | Clean build verified directly prior to final E2E & UI runs (`task-3712`). |
| Backend Unit Tests | `npm test` (`forge-backend/`) | **3 suites, 12 tests PASS** (`8.355s`) | `money.helper.spec.ts`, `owner-phase1.spec.ts`, `pdf-qr.spec.ts`. |
| Backend Isolated E2E (`forge_test`) | `DATABASE_URL=.../forge_test npm run test:e2e` | **8 suites, 25 tests PASS** (`24.688s`) | `owner-phase4-targeted-preflight.e2e-spec.ts` (`7.803s`), `owner-phase4-memberships.e2e-spec.ts`, `owner-phase4-preflight.e2e-spec.ts`, `owner-phase3-finance.e2e-spec.ts`, `owner-phase2-accounting.e2e-spec.ts` (`SINGLE_JE_LATENCY_MS: avg=15.11, max=17.50`), `owner-phase1.e2e-spec.ts`, `stage2-workouts.e2e-spec.ts`, `app.e2e-spec.ts`. |
| Web Console Typecheck, Lint & Build | `cd forge-owner-web && npx tsc --noEmit && npm run lint && npm run build` | **Exit 0 (`36/36` routes)** | `0` TS errors, `0` ESLint errors, **`0` ESLint warnings** (`useMemo` `branches` stabilization across `attendance`, `expenses`, `members`, `sales`, `training` + GST `taxCodes` selector in `expenses`; `task-3617`). |
| Web Interactive Playwright | `verify_phase4_web.mjs` (`1440×920` Light/Dark + `390×844` Mobile) against `:3045` (`forge_test`) | **Exit 0 (`PHASE4_PLAYWRIGHT_PASS`)** | `0` console errors, `0` page errors, `0` HTTP `5xx`, zero `390×844` horizontal overflow across `members`, `attendance`, `training`, `automation`, `expenses`, `overview` (`task-3684`). |
| Flutter Analyze & Tests | `cd forge-app && flutter analyze && flutter test -j 1` | **Analyze: 0 issues (`10.7s`); 25/25 tests PASS (`00:41 +25`)** | Includes all `22` regression tests plus `3` new tests in `owner_phase4_ops_portal_test.dart` (`MemberPortalScreen` & `PocketPhase4OpsView` at `390×844`, plus feature-flag isolation) (`task-3716`). |
| Flutter Android Debug APK | `flutter build apk --debug` (QA `--dart-define` `24.9s` + clean default pilot `12.8s`) | **Built cleanly** | QA APK (`FORGE_API_URL=http://10.0.2.2:3045`, `FORGE_ENABLE_PHASE2=true`, `FORGE_ENABLE_OWNER=true`) verified live on `Pixel_8` (`emulator-5554`), followed by clean default pilot APK rebuild (`task-3778`). |
| Native iOS `.ipa` Build | `xcodebuild` / `pod` | **Intentionally Deferred** | Blocked on macOS host (`CommandLineTools` only; full Xcode & CocoaPods not installed). |

---

## 2. Phase 3 Pre-Flight Hardening Evidence (`owner-phase4-preflight.e2e-spec.ts`)

1. **Gate 4.1 (`24` PostingRules & Expense SubType Classification):**
   - Verified `24` posting rules including Phase 4 rules `FREEZE_FEE_INCOME`, `MEMBERSHIP_EXTENSION_INCOME`, `PT_DEFERRED_INVOICE`, `PT_SESSION_DELIVERED`.
   - Verified custom `FINANCE_COST` (`6095`) & `DEPRECIATION` (`6105`) accounts posted `1000000` paise (`₹10,000.00`) revenue, `200000` paise (`₹2,000.00`) OpEx -> `800000` paise (`₹8,000.00`) EBITDA -> `80000` paise (`50000 + 30000`) finance & depreciation -> `720000` paise (`₹7,200.00`) Net Profit identically in both Accounting P&L and Profit Tracker.
2. **Gate 4.2 (`9` DB Immutability Triggers & Historical AR `?asOf`):** Verified database triggers block illicit direct SQL tampering on posted journals/lines; `?asOf=2026-04-18` reconstructed historical `450000` paise (`₹4,500.00`) outstanding prior to later payment settlement.
3. **Gate 4.3 (FY Close/Reopen/Reclose & Locked Reversal):** Verified locked-period journal reversal returns `400`/`403`/`409`/`422`; FY close -> audited reopen -> reclose transitions cleanly.
4. **Gate 4.4 (Budget Edit/Archive):** Created `April Rent Cap` (`2500000` budget vs `700000` actuals), edited to `3000000`, archived (`ARCHIVED`), and rejected post-archive edits (`400`).
5. **Gate 4.5 (PDF Generation):** Verified real `%PDF-` binary invoice/receipt PDF output.

---

## 3. Phase 4 Domain Scenarios & Concurrency Proof (`owner-phase4-memberships.e2e-spec.ts`)

1. **Plan Versioning, Family Seats & Price Snapshots:**
   - Annual Family Plan (`FAM-ANN`, `₹12,000` / `1200000` paise, `beneficiaryLimit=3`) added `2` family beneficiaries (`3` total seats) and rejected a `4th` beneficiary with `409`.
   - Creating Plan Version 2 (`1500000` paise) left existing `v1` contract pricing locked at `₹12,000`.
2. **Freeze, Overlap Protection, Pause RevRec & Early Unfreeze:**
   - Freeze `2026-05-01..2026-05-15` billed `₹500` (`50000` paise) freeze fee via `FREEZE_FEE_INCOME` and set `pauseRevenueRecognition=true`.
   - Overlapping freeze rejected `409`.
   - Running revenue recognition up to `2026-05-05` recognized strictly `1` installment (April) while skipping paused May.
   - Early unfreeze on `2026-05-10` applied `10` frozen days (`endDate` shifted `2027-03-31 -> 2027-04-10`, `totalFrozenDays=10`); duplicate unfreeze returned `409`.
3. **Complimentary Extensions (`0` GL Entries) & Idempotent Early Renewals:**
   - `COMPLIMENTARY` `+5` day extension updated `endDate` (`2027-04-10 -> 2027-04-15`) with **zero** new `JournalEntry` rows (`jeAfter === jeBefore`).
   - Early renewal with idempotency key chained `startDate = 2027-04-16`; replaying same key returned `idempotentReplay: true` pointing to the same contract ID.
4. **Upgrade Preview/Execution & Role-Gated Cancellation:**
   - `QTR-UPG` (`600000` paise paid) -> `FAM-ANN` upgrade computed credit `0 < previousRemainingCredit <= 600000` paise (strictly bounded by actual paid cash).
   - `SALES_RECEPTION` attempting contract cancel was denied (`403` lacking `MEMBERSHIP_CANCEL_APPROVE`); `OWNER` succeeded (`CANCELLED`).
5. **Member Portal Invite Security, Digital Card QR & Cross-User Isolation:**
   - Unlinked member `GET /member/subscriptions/overview` returned `{ linked: false }` (never auto-linked by phone or email).
   - Redeeming single-use `fgm_...` invite linked Member 1 (`201`); Member 2 re-submitting the same token received `409`.
   - Member 1 fetched `FORGE:CARD:V1:...` (`qrModules >= 21×21`) and downloaded invoice PDF (`200 %PDF-`); Member 2 requesting Member 1's invoice PDF received `403`.
6. **QR Attendance, Cooldown Race, Access Override & Freeze Denial:**
   - QR scan check-in `ALLOWED`, concurrent duplicate QR check-ins returned `[409, 409]` cooldown conflicts under `FOR UPDATE` row locking.
   - `SALES_RECEPTION` lacking `ACCESS_OVERRIDE` received `403` on manual override whereas `BRANCH_MANAGER` received `201`.
   - Member self-requested freeze approved by Manager caused subsequent manual check-in to record audited `DENIED` (`reasonCode: FROZEN`).
7. **PT Packages (`2110 -> 4020`), Concurrency Lock & Trainer Boundary:**
   - `10`-session package (`1000000` paise) created `1000000` paise deferred liability (`PT_DEFERRED_INVOICE`); booking outside trainer availability returned `409`.
   - Completing `1` session as Trainer (`201 COMPLETED`) recognized `100000` paise (`₹1,000.00`, `DR 2110 -> CR 4020`) via `PT_SESSION_DELIVERED`, leaving `availableSessions=9` and `remainingDeferredLiability=900000`.
   - Concurrent double-booking of a `1`-session package returned strictly `[201, 409]`.
   - Trainer `/pt/schedule` omitted financial revenue (`recognizedRevenue: null`) and direct P&L/Banking calls returned `403`. Cross-org and cross-branch attendance queries returned `403`.
8. **Reminder Preparation (No Live External Sends):**
   - `OptOut` customer marked `SKIPPED`; duplicate same-day rule evaluation returned `newIntentsCreated=0`; consented dispatch marked `DISPATCHED_MOCK` while `ENABLE_OPENWA_LIVE=false`.

---

## 4. Interactive Web (`Playwright`) & Live Android (`Pixel_8`) Accounting State

Verified live E2E financial state seeded via `verify_phase4_web.mjs` (`orgId=cmx7tkoom0004mrh3a0cdwzy2`, `task-3684`):
- **Member Plan (`₹6,000` 3M Deferred) + Payment (`₹6,000`) + Period 1 RevRec (`₹2,000`) + Freeze Fee (`₹500`) + Early Renewal (`₹6,500` v2) + PT Purchase (`₹10,000`) + 1 PT Session Delivered (`₹1,000`):**
  - **Trial Balance:** Balanced (`Total Debit = ₹23,000.00`, `Total Credit = ₹23,000.00`)
  - **Balance Sheet:** Balanced (`Total Assets = ₹23,000.00`, `Total Liabilities & Equity = ₹23,000.00`)
  - **Profit & Loss:** `Net Profit = ₹3,500.00` (from Freeze Fee `₹500.00` + `1/10` delivered PT session `₹1,000.00` + earned membership allocation `₹2,000.00`; remaining `₹19,500.00` unearned liability stays deferred cleanly on `2110`)
- **Playwright Interactive Console:** Exercised Members directory, Plan v2 creation (`₹6,500.00` while v1 contract stayed `₹6,000.00`), Portal invite generation (`fgm_9-ZXlPFNUVcHVOuo4G-ajacGH1r-p5uM`), Client 360 QR card inspection, Freeze/Unfreeze (`+1d`), Complimentary Extension (`+5 days`, zero GL), Early Renewal (`MEM-000002`), Attendance QR check-in/checkout (`ALLOWED (CHECKED_OUT)`), PT package creation/assignment/appointment/completion, Reminder rules + deduped evaluation + mock dispatch, Hardened Budget creation (`Adyar Ops Budget`), Overview KPIs, Dark Mode, and `390×844` responsive views (`0` errors, `0` horizontal overflows).
- **Android `Pixel_8` (`emulator-5554` against `:3045` `forge_test`, `PIXEL8_PHASE4_ALL_PASSED`):**
  - Owner (`pw.p4.owner.mx7tkok4@forge.test`) -> Overview (`Active Branches: 2`, `Team Roles: 2`, `Audit Events: 26`, `Bank Balance: INR 6000.00`, `Monthly Revenue: INR 3500.00`) and Pocket Owner `Operations` tab showed live `On Floor Now: 0`, `Today Check-Ins: 1`, `Arjun Mehta (ALLOWED) QR_SCAN • CHECKED_OUT`, `MEM-000002 PENDING_PAYMENT`, `MEM-000001 ACTIVE`, `Arjun Mehta <-> Coach Devendra Rao COMPLETED`, and `Planned • Phase 8` card.
  - Member (`pw.p4.member.mx7tkok4@forge.test`) -> Home (`Hi, Arjun.`, `Week 49`, strictly 5 tabs), `Exercises (500)` (`High-to-Low Cable Woodchop`, `Two-Hand Kettlebell Swing`, `Kettlebell Goblet Squat`), and `Settings -> Gym Membership Portal` after redeeming `fgm_9-ZXlPFNUVcHVOuo4G-ajacGH1r-p5uM` rendered live QR (`Entry Code: MYCJG7D6 • Plan MEM-000001`), `MEM-000002`, `Request Freeze`, `Request Renewal`, and `10-Session Transformation (PT-000001)` (`Linked cleanly to Iron House P4 mx7tkok4 (CUST-000001)`).
