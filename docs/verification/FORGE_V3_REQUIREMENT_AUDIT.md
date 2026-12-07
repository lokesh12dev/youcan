# FORGE FITNESS — Product Transformation V3 Requirement Audit

**Audit Date:** 2026-12-07  
**Branch:** `forge/master-integration` (extending checkpoint `ca0441c`)  
**Environments Audited:** `forge-backend` (PostgreSQL `forge_test` + `forge_pilot_verify`), `forge-owner-web` (`127.0.0.1:3100`), Native Android `app/` (`Pixel_8` API 37 emulator), `forge-app/` (Flutter cross-platform).

> **Strict Audit Classification Legend (Product Transformation V3 Mandate 7):**
> `Runtime verified` · `Unit verified` · `Implemented but unverified` · `Partial` · `UI only` · `Blocked` · `Not implemented` · `Intentionally deferred`

---

## 1. Authentication, Portal Separation & Handoff Security

| V3 Requirement Domain | Classification | Observed Evidence & Boundaries |
| --- | --- | --- |
| Universal Sign-In & Role-Routed Destination (`CLIENT`, `TRAINER`, `OWNER`, Staff) | **Runtime verified** | Single login routes `lokesh@forgefitness.app` → `ClientMainShell`, `trainer@forgefitness.app` → `TrainerMainShell`, `owner@forgefitness.app` → Owner Web PKCE handoff in `Chrome` (`Pixel_8` verified); 5 isolated QA logins including `reception@forgefitness.app` (`SALES_RECEPTION`) & `accountant@forgefitness.app` (`ACCOUNTANT`) verified HTTP `201`. |
| Mandatory S256 PKCE & Single-Use Owner Web Handoff (`/auth/web-handoff/*`) | **Runtime verified** | Missing `codeChallenge`/`codeVerifier` returns `400`, wrong origin returns `403`, wrong verifier returns `401` (`crypto.timingSafeEqual` S256 check), exchange issues `HttpOnly; SameSite=Lax` BFF cookie (`200`), replay returns `401`, and `window.history.replaceState` strips `#v=` on `/handoff`. Verified both in `portal-routing.e2e-spec.ts` and live HTTP + Chrome flow. |
| Session Persistence (`Keep me signed in`), Cold Restart & Account Switching Isolation | **Runtime verified** | `ForgeAuthScreen` defaults `keepSignedIn = true`; cold restart (`am force-stop`) preserves Client & Trainer destinations; switching accounts clears prior role workspace state without leaking Client/Trainer data (`Pixel_8` verified). |
| Clerk Development Auth Instance & Live Google/Apple OAuth Keys | **Intentionally deferred** | Backend `ENABLE_CLERK_AUTH=false` and empty `GOOGLE_CLIENT_ID` fail closed (`401`); covered in backend unit/E2E fixture specs (`clerk-dev.e2e-spec.ts`) without live production provider keys. |

---

## 2. Client Product Experience (`app/` & `forge-backend/`)

| V3 Requirement Domain | Classification | Observed Evidence & Boundaries |
| --- | --- | --- |
| Client Home (`Today's Workout`, Weekly Activity Strip, Metrics, Preview & Live Runner) | **Runtime verified** | Verified on `Pixel_8`: `Lower Body & Posterior Chain` hero + `Preview` sheet (`Main (3)`, `Warm-Up (8)`, `Cool-Down (8)`) + Live Runner rest timer (`30s/60s/90s/120s`), set logging (`kg/Reps/RPE`), and inline `Demo` playback. |
| Client Exercise Media Registry (`4,500`-record Reconciliation & H.264 Playback) | **Runtime verified** | Reconciled all `4,500` `asset_inventory.csv` entries into `1,315` approved playable H.264 MP4s (`1,305` baseline + `10` visually verified studio/3D/coach demos rescued from over-filtering) across `496` canonical exercises (`0` pending in `11 Review Needed`, `813` static infographic collage slides rejected). Verified HTTP `206` MP4 stream + JPEG thumbnails and Media3 ExoPlayer playback (`0:01/0:20` progress). |
| Learn Hub & 110+ Distinct Editorial Guides (`Hub`, `Articles`, `Videos`, `Workouts`, `Diets`, `Recipes`, `Tools`) | **Runtime verified** | `LEARN_CATALOG_ARTICLES` (`prisma/learn-catalog/`) seeded into `forge_pilot_verify` (`110` unique articles returned via `/learn/articles` with multi-section `## Overview`, `## Practical Protocol & Technique`, `## Common Mistakes`, `## Key Takeaways`). `ForgeLearnTab` provides summary previews, search across `110` articles, horizontal Category filter chips (`All (110)`, `Saved (N)`, domain tags), Related Form Videos inside the modal reader, and per-user persisted bookmarks surviving `am force-stop`. |
| Indian Nutrition Hub (`FORGE Fuel`), Custom Foods & Barcode/Log Sync | **Unit verified** / **Runtime verified** (food log & meal sync) | Calorie/macro logging & offline-online outbox sync previously runtime-verified; Nutrition AI Vision/Assistant cleanly fail closed (`503`) without `GEMINI_API_KEY` (`learn-m3.unit.spec.ts` `4/4`). |
| AI Form Cam Live Camera Pose Inference (`OpenCV`/`MediaPipe`/`MLKit`) | **Partial** / **Intentionally deferred** | Live workout & exercise guidance is complete; full hardware computer-vision rep-counting overlay (`Form Simulator` fallback in Flutter) remains scoped beyond current text/media milestone without fabricating mock camera detections. |

---

## 3. Trainer Workspace & FORGE Connect (`/space`)

| V3 Requirement Domain | Classification | Observed Evidence & Boundaries |
| --- | --- | --- |
| Strict Trainer Workspace Separation (`Today`, `Clients`, `Programs`, `Inbox`, `More`) | **Runtime verified** | `Coach Arun` loads `TrainerMainShell` scoped strictly to assigned gym clients (`Lokesh`), clients needing attention, PT schedule, and canonical exercise demo browser — zero Client calorie/logbook chrome. |
| `FORGE Connect` Rich Coaching Inbox (Text, Workout/Video Cards, Reactions, Quoted Replies, Search, Attachments, Voice Notes, Read Receipts) | **Runtime verified** | Migration `0029_space_connect_rich` adds `replyToMessageId`, `reactionsJson`, and `SpaceAttachment` (`GET ?search=`, `POST /:id/react`, 6MB file/voice upload & `206` range stream). Verified via `coaching-space.e2e-spec.ts` (`1/1`) AND live 2-way `Pixel_8` walkthrough (`Lokesh` ↔ `Coach Arun`, live `🔥 1` reaction sync, `Play HD Demo` Media3 playback from `VIDEO CARD`, emerald `Read` receipts, `LIVE SOCKET`). |
| `FORGE Connect` Live Audio/Video Calls | **Intentionally deferred** | Documented architectural & TURN/SFU evaluation in `docs/integrations/FORGE_CONNECT_CALLING_EVALUATION.md` (`LiveKit` recommended behind `ENABLE_SPACE_RTC=false`). Android Inbox shows honest unavailability banner with zero fake dialer controls. |

---

## 4. Owner Business OS & WACRM Integration (`forge-owner-web/` & `forge-backend/src/owner/`)

| V3 Requirement Domain | Classification | Observed Evidence & Boundaries |
| --- | --- | --- |
| Multi-Branch Org Command Center (`/owner/overview`, `/owner/today`, `/owner/analytics`) | **Runtime verified** | Live PostgreSQL metrics, date filtering, cashflow/lead/branch charts, and Executive AI Copilot (`/intelligence/owner/.../assistant`). |
| Complete Accounting, Debt, Banking & Tax Ledger (`17` `/owner/accounting/*` views, `/owner/debt`, `/owner/banking`, `/owner/expenses`) | **Runtime verified** | Deferred Postgres journal immutability triggers (`0002`), lossless `BigInt` paise money arithmetic, Balanced Trial Balance (`Diff: ₹0.00`), Operating GL running balances, and loan issuance/repayment verified in E2E and Chrome (`accountant@forgefitness.app`). |
| Inventory, Purchasing & Equipment/HR-Payroll (`/owner/inventory`, `/owner/purchasing`, `/owner/equipment`, `/owner/hr-payroll`, `/owner/front-desk`) | **Runtime verified** | SKUs, stock counts, PR→PO→GRN→Vendor Bills, fixed asset AMC logs, employee attendance, and monthly payroll accrual + PDF payslips built and runtime-verified. |
| WACRM Business Inbox (`/owner/inbox`: 3-Pane Above-Fold Layout, Knowledge & AI Grounded Drafts, Support Tickets, Quick Replies, Visual Workflow Studio) | **Runtime verified** | Migration `0028_wacrm_kb_tickets` adds `OrgKnowledgeEntry` + `SupportTicket`. Desktop `1280×800` 3-pane layout fits above the fold (`Send` unobstructed; top toast placement); `Knowledge & AI` entry creation, `Grounded Draft` (`suggest-reply`), `+ Escalate Support Ticket` (live pill counter increment + `Tickets` resolve flow), and `Visual Workflow Studio` step modal all verified live in Chrome (`owner@forgefitness.app`) + `communication.unit.spec.ts` (`9/9`) + sequential `owner-phase6-comms.e2e-spec.ts`. |
| WACRM CRM Hub (`/owner/crm`: Contact 360, Custom Fields, Editable Pipelines/Stages, Saved Views, Multi-Select Bulk Assign, Lead Capture Snippet) | **Runtime verified** | Contact 360 renders `Linked Leads`, `Support Tickets`, and `Custom Contact Fields`; Pipeline Config supports stage reordering & new pipelines, custom field schema CRUD, and branch-specific embeddable Lead Capture snippet; Leads table supports Saved Views + multi-row Bulk Assign; fixed `SALES_RECEPTION` `TRANSACTIONS_READ` 403 leak on `/owner/crm` (`reception@forgefitness.app` verified clean in Chrome). |
| Multi-Role Owner Web RBAC (`OWNER`, `SALES_RECEPTION`, `ACCOUNTANT`) | **Runtime verified** | Verified live in Chrome (`1280×800`) across all 3 accounts: `OWNER` (`All Branches`), `SALES_RECEPTION` (`Adyar Flagship` scope, CSV/Finance controls withheld cleanly on Front Desk & CRM), and `ACCOUNTANT` (`All Branches`, Accounting & General Ledger active). *Minor UX note recorded: left-hand sidebar still displays top-level links across modules even when clicking them opens role-enforced states (`DeniedState`), which enforces security server- and page-side cleanly.* |
| Live External Messaging & Payment Processing (`OpenWA`, `Instagram Graph`, `Razorpay/Stripe`, `Cloudinary`) | **Intentionally deferred** | All safety switches remain `false` (`ENABLE_OPENWA_LIVE=false`, `ENABLE_INSTAGRAM_LIVE=false`, `FORGE_MEDIA_ENABLE_CLOUDINARY=false`); provider contracts verified via HMAC/adapter/unit specs (`communication.unit.spec.ts`) and loopback tests without dispatching external live messages or touching production `Neon`/`Render`/`forge_dev`. |

---

## 5. Flutter Cross-Platform Companion (`forge-app/`)

| V3 Requirement Domain | Classification | Observed Evidence & Boundaries |
| --- | --- | --- |
| Crimson Theme Parity, Core Workout/Auth/Nutrition & Pocket Owner Finance | **Unit verified** | `flutter analyze` and `flutter test` (`43/43`) verify Auth, Home, Offline AES Vault, Analytics, and Pocket Owner Finance; native iOS `.ipa` build remains **Blocked** on host macOS environment lacking full Xcode/CocoaPods (`CommandLineTools` only), and newer V3 CRM/KB screens live on `app/` + `forge-owner-web/`. |
