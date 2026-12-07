# FORGE FITNESS V4 — Execution State & Acceptance Matrix

**Current milestone:** Milestone 2 (Stage A Client Training Core: Onboarding, Home, Train, Live Runner)  
**Latest verified commit:** `fcaa945` -> committing Milestone 0+1 checkpoint  
**Canonical mobile target:** `forge-app/` (Flutter shared codebase + native iOS Swift / Android Kotlin bridges; `app/` retained as Kotlin functionality reference until parity verified)  
**Backend & Data Safety:** `forge-backend/` preserved cleanly (`ENABLE_PHASE2_WORKSPACES="false"`, `ENABLE_OWNER_CONSOLE="false"`, `ENABLE_OPENWA_LIVE="false"`, `ENABLE_SPACE_RTC="false"` in checked-in `.env`; `forge_dev` untouched)

## Environment & Hardware Status (Observed)
- **Xcode & iOS SDK:** `Xcode 27.2` (`Build 27B52`), `xcode-select` active at `/Applications/Xcode.app/Contents/Developer`, `CocoaPods 1.17.0`, iOS `27.2` Simulator `iPhone 17` (`AD841D82-01AB-4AF9-B687-BE4B0C237A01`) **Booted**.
- **Database & Local QA Daemon:** `forge-postgres` healthy (`127.0.0.1:5433`), migration `0030_otp_purpose` applied on `forge_test` and `forge_pilot_verify`; local `forge-backend` running on `:3030`.
- **Disk Budget:** `23Gi` available on `/System/Volumes/Data` (strict sequential build policy active).
- **Physical Device Hardware:** Camera barcode scan, live Vision/CameraX pose accuracy, microphone voice recording hardware, push delivery, and App Store/Play Store release signing await physical iPhone / Android test hardware & signing credentials.

## Feature Acceptance Matrix

| Feature | Client UI | Trainer UI | Backend | Persistence | Security | iOS Sim | Android CLI | Physical Device | Remaining Issue |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Design System & Splash | VERIFIED | VERIFIED | N/A | IMPLEMENTED | N/A | VERIFIED (`sim_m1_auth.png`) | PENDING | N/A | Dark `#0B0B0D` + Crimson F-anvil splash verified on `iPhone 17` |
| Auth, Sign-Up Persistence & OTP | VERIFIED | VERIFIED | VERIFIED (`app.e2e-spec.ts` 5/5) | VERIFIED (`widget_test` 8/8) | VERIFIED (`0030_otp_purpose`) | VERIFIED (`sim_m1_auth_screen.png`) | PENDING | N/A | Purpose-bound OTP (`SIGNIN`/`PASSWORD_RESET`), atomic consumption, Sign Up session persistence verified |
| Onboarding & Server Sync | PARTIAL | N/A | VERIFIED | PARTIAL | VERIFIED | PENDING | PENDING | N/A | Milestone 2: streamline 4-step `<60s` flow + sync goals/equipment/weekdays to `PATCH /auth/me` |
| Client Home & Live Workout | PARTIAL | N/A | VERIFIED | PARTIAL | VERIFIED | PENDING | PENDING | N/A | Milestone 2: unify single Hero Workout card, wall-clock timer, set/exercise delete/swap/supersets, Plate Calc |
| Exercise Library & Education | PARTIAL | PARTIAL | VERIFIED | PARTIAL | VERIFIED | PENDING | PENDING | N/A | Milestone 2: fix categories/equipment filters, guided setup/execution/mistakes, interactive Muscle Feedback |
| Nutrition, Indian Foods & Barcode | PARTIAL | NOT STARTED | VERIFIED | PARTIAL | VERIFIED | PENDING | PENDING | HARDWARE | Milestone 3: Indian foods, custom food/recipe CRUD, editable macros, honest barcode/meal camera states |
| Learn Hub & 110 Articles | PARTIAL | N/A | VERIFIED | PARTIAL | VERIFIED | PENDING | PENDING | N/A | Milestone 3: expose 110 articles, account-scoped bookmarks, real profile Calculators + Apply |
| FORGE Connect (`/space`) | PARTIAL | NOT STARTED | VERIFIED | PARTIAL | VERIFIED | PENDING | PENDING | N/A | Milestone 6: sticky composer, attachment cards/uploads, reactions, quotes, cursor pagination, reconnect |
| Trainer Shell, 360, Notes, Studio | N/A | STARTER SHELL | PARTIAL | NOT STARTED | PARTIAL | PENDING | PENDING | N/A | Milestone 4–5: live Today, Roster, Client 360 + PostgreSQL `TrainerClientNote`, Program Studio, Check-ins, Calendar |

## Completed Milestones & Next Action
- **Milestone 0+1 Verified:** `forge-backend` `0030_otp_purpose` + `tsc --noEmit` + `npm run build` + `app.e2e-spec.ts` (`5/5`); `forge-app` `flutter analyze` (`0` issues) + `flutter test` (`45/45` passed); `flutter build ios --simulator --debug` launched & visually inspected on `iPhone 17`.
- **Next implementation action:** Milestone 2 — Stage A Client Training Core (`onboarding_flow.dart` `<60s` 4-step + `PATCH /auth/me`, unified `HomeTab` single Hero Workout card + persistent timer, upgraded `ExercisesTab`/`Train` + Guided Education + Interactive Body-Map Muscle Feedback, and `WorkoutSessionScreen` Pro set/exercise/superset/swap/plate-calc engine).
