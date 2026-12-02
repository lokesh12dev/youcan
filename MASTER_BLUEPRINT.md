# FORGE FITNESS — Master Blueprint

**Last Updated:** 2026-12-02  
**Workspace Root:** `/Users/m.lokesh/Desktop/youcan`  
**Recovery Baseline:** `.backups/pre_recovery_2026-12-02.tar.gz` and `.backups/dev.db.pre_recovery.bak`

---

## 1. Product Vision & Phased Launch Strategy

FORGE FITNESS is an offline-first mobile fitness platform for Android and iOS.

### Launch Phase Discipline (Individual-User-First Pilot)
- **Phase 1 (Current Target — Individual-User Pilot, Stages 1–8):**
  - Strictly for individual gym/home fitness members (`role = CLIENT`).
  - Core capabilities: secure account management, workout planning & tracking, curated exercise demonstrations + beginner feedback loop, clean-room offline-first nutrition tracking, scientifically validated fitness calculators, verified Chennai gym discovery, and real on-device AI camera form coaching.
  - **Personal Trainer (`TRAINER`) and Gym Owner (`OWNER`) workspaces MUST remain disabled (`ENABLE_PHASE2_WORKSPACES=false`)** on both client UI and backend APIs (`403 Forbidden`) until the individual-user pilot passes all verification gates.
- **Phase 2 (Post-Pilot — Stage 9):**
  - Independent FORGE account-to-account Inbox messaging, verified Personal Trainer coaching workflows with explicit client consent, and multi-tenant Gym Owner CRM/ERP.

---

## 2. Non-Negotiable Engineering & Integrity Rules

1. **Zero Fabricated Data:** Never invent gym fees, live occupancy, ratings, operating hours, nutritional values, workout completion metrics, user conversations, or synthetic AI pose detection presented as live inference. Display missing values honestly as `"Unavailable"`.
2. **Fail Closed on Auth & Security:** Never fall back to an authenticated session when login/registration/OTP/OAuth fails or when the backend is unreachable (except restoring an already-authenticated, locally stored valid session for offline continuation).
3. **Truthful UI Controls:** Never ship a button that only displays a SnackBar/Dialog without performing its intended operation, and never display static constants as computed progress.
4. **License & Media Compliance:**
   - `OpenNutriTracker 2 copy/` is licensed under **GPLv3**. Do **NOT** copy GPLv3 source code into `forge-app/`. Implement equivalent clean-room Flutter functionality (using permissively licensed dependencies such as `hive_ce`, `flutter_secure_storage`, `flutter_bloc`, `mobile_scanner`) or remove misleading `"OpenNutriTracker"` branding until an approved GPLv3 boundary exists.
   - `OpenWA copy/` is licensed under **MIT** and wraps unofficial WhatsApp clients (`whatsapp-web.js` / `@whiskeysockets/baileys`). Do **NOT** depend on unofficial WhatsApp automation for authentication-critical OTPs or user messaging.
   - `Gym exercise  copy/Exercise Library/` (`4,500` files) contains `1,580` `12 Non-Workout Media` files, `91` `13 Nutrition and Wellness Media`, `674` SHA-256 duplicates, and third-party media (`Demic media supplied in folder`, `Fitify`, `Your Move`). Exercise ingestion MUST exclude non-workout media, deduplicate by hash and semantic movement, fix/exclude broken paths (`385`, `419`), and track source attribution / licensing clearance before commercial store distribution.
   - `gymasset copy/` (`26` gyms, `52` images) and `allgymlocation copy/` (`1,713` Chennai rows, `72` atlas pages) contain mixed open licenses (`Overture Maps CDLA-Permissive-2.0`, `OpenStreetMap ODbL`, `DataMeet CC BY-SA 2.5 India`) plus third-party listing screenshots; only redistributable metadata and explicitly permitted media may ship in production.
5. **Isolated Test Databases:** Automated tests MUST NEVER mutate `forge-backend/prisma/dev.db`. Backend tests must run exclusively against an isolated test database (`forge-backend/prisma/test.db`).

---

## 3. Architectural Blueprint

### Client (`forge-app/`)
- **Framework:** Flutter `3.47.9` / Dart `3.13.7` targeting Android & iOS (with Web/Desktop compatible fallbacks).
- **Visual System:** Off-white `#F7F7F5` background, pure white `#FFFFFF` surface, electric lime `#D4F95A` primary accent (`#ECF9B8` soft lime), charcoal `#161616` primary ink, light/dark/system theme modes.
- **Navigation:** Five primary member tabs preserving state across switches: `Home`, `Exercises`, `Learn`, `Inbox` *(pending final owner approval of `Inbox` vs `Space`)*, `Settings`.
- **Offline-First Persistence:**
  - `flutter_secure_storage` stores JWT tokens and generates/holds a 256-bit AES key in iOS Keychain / Android Keystore.
  - `hive_ce` (`HiveAesCipher`) stores authenticated session snapshot, user-scoped domain data, and an idempotent offline mutation outbox (`OutboxItem` keyed by `clientId`) for background/reconnect synchronization.
- **Environment Configuration:** `AppConfig` resolves API URLs via `--dart-define=FORGE_API_URL=...` (defaulting safely to `http://10.0.2.2:3030` on Android emulator and `http://localhost:3030` on iOS Simulator/Desktop/Web; HTTPS enforced in release builds).

### Backend (`forge-backend/`)
- **Runtime:** NestJS v10 + TypeScript + Prisma `5.22.0` + Express + Socket.IO.
- **Database:** SQLite for local dev (`dev.db`) and isolated test (`test.db`) via formal Prisma migrations (`prisma/migrations/`), with PostgreSQL readiness for cloud deployment.
- **Security Posture:** Global `JwtAuthGuard` (`APP_GUARD`) enforcing JWT verification + server-side `tokenVersion` revocation check on every endpoint by default (`@Public()` reserved strictly for health, login, register, and OTP endpoints); `@Roles()` + `PilotFeatureGuard` blocking Trainer/Owner routes in solo pilot; strict resource ownership (`userId === req.user.userId`) on all user data; rate limiting on auth/OTP endpoints; strict DTO validation (`whitelist: true, forbidNonWhitelisted: true`).

---

## 4. Implementation Roadmap (Stages 1–9)

| Stage | Scope | Release Gate |
| :--- | :--- | :--- |
| **Stage 1** | Secure Foundation (Docs, Backup, Auth/JWT/RBAC, Secure Storage, AES Offline Vault & Sync Queue, Platform Permissions, Prisma Migrations, Isolated Test DB, Pilot Gate) | `flutter analyze`, `flutter test`, `tsc --noEmit`, `npm run build`, isolated `test.db` E2E & RBAC security tests pass; persistence after restart & offline verification pass. |
| **Stage 2** | Core Workout Engine (Plans, Sessions, Sets/Reps/Weights, Timers, History, PRs, Overload, Home Integration) | Real workouts persisted offline/online; Home stats & 7-day calendar derived strictly from real DB records. |
| **Stage 3** | Clean-Room Nutrition System (Food Search, Indian Food Data, Barcode, Macros, Custom Foods/Recipes, Diary) | Full offline/online meal diary, barcode, macro targets, zero GPLv3 contamination. |
| **Stage 4** | Exercise Library Pipeline (4,500 catalog curation, hash/semantic dedupe, full technique cues, pain-aware feedback loop) | Zero broken paths/duplicates; pain feedback swaps/adjusts exercise safely. |
| **Stage 5** | Learn & Validated Tools (Scientific Articles, Diets, Recipes w/ Instructions, Tested Calculators w/ Disclaimers) | Unit-tested BMI/BMR/TDEE/Macros/1RM/Plates/BodyFat across gender/units. |
| **Stage 6** | Design System & Navigation (Typography, Light/Dark/System Themes, Responsive Cards, `IndexedStack`, Animations, Tab 4 Naming Finalization) | Pixel-checked 390px & tablet layouts, accessibility scaling, state preservation. |
| **Stage 7** | Gym Discovery (`gymasset` + `allgymlocation` merge without fake prices, filters, GPS sort, details, external maps) | Zero invented prices/occupancy; missing fields shown as unavailable. |
| **Stage 8** | Real AI Form Coach (CameraX/AVFoundation stream + on-device pose ML + `OneEuroFilter` + `FormAnalyzer` + video validation) | Real camera landmarks verified on recorded lifts; transparent accuracy limits. |
| **Stage 9** | Post-Pilot Communication & Multi-Role Platform (Authenticated Inbox, Consent-Gated Trainer & Tenant-Isolated Owner CRM/ERP) | Passes only after Stages 1–8 solo pilot gates pass. |

---

## 5. Architectural Decision Log (ADR Summary)

| ID | Decision | Rationale |
| :--- | :--- | :--- |
| **ADR-001** | Clean-room nutrition & offline storage (`hive_ce` + `flutter_secure_storage`) instead of copying `OpenNutriTracker 2 copy` code. | `OpenNutriTracker 2 copy` is GPLv3; copying its code would require relicensing the entire FORGE app under GPLv3. `hive_ce` and `flutter_secure_storage` are permissively licensed dependencies. |
| **ADR-002** | Global default-deny `JwtAuthGuard` + `tokenVersion` revocation in NestJS. | Eliminates unauthenticated IDOR endpoints and enables instant server-side logout invalidation even with stateless JWTs. |
| **ADR-003** | Disable `OpenWA` for auth OTP & disable Trainer/Owner workspaces during pilot (`ENABLE_PHASE2_WORKSPACES=false`). | Unofficial WhatsApp automation risks account bans/passkey lockouts; pilot strategy requires solo-user focus before coaching/owner rollout. |
| **ADR-004** | Separate `prisma/test.db` for automated backend testing. | Prevents test runs from inserting fake records into `dev.db` (as happened previously in `FoodLog` / `FormSession`). |
