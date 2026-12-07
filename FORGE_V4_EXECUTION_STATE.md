# FORGE FITNESS V4 — Execution State & Acceptance Matrix

**Current milestone:** Milestone 6–7 (Stage C FORGE Connect `/space`, Cursor Pagination, Check-ins & AI Form Coach polish)  
**Latest verified commit:** `78d9a7b` -> committing Milestone 6–7 checkpoint  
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
| Onboarding & Server Sync | VERIFIED | N/A | VERIFIED | VERIFIED | VERIFIED | PENDING | PENDING | N/A | 4-step `<60s` onboarding + `PATCH /auth/me` sync verified (`onboarding_flow_test.dart` 7/7) |
| Client Home & Live Workout | VERIFIED | N/A | VERIFIED | VERIFIED | VERIFIED | PENDING | PENDING | N/A | Single Hero Workout card, wall-clock timer, hydration card, Failure/Superset/Duplicate/Swap/Plate Calc verified (`stage2_workout_engine_test.dart` 6/6) |
| Exercise Library & Education | VERIFIED | PARTIAL | VERIFIED | VERIFIED | VERIFIED | PENDING | PENDING | N/A | Equipment filters, structured cues, interactive Body-Map Muscle Feedback, dynamic media baseUrl |
| Nutrition, Indian Foods & Barcode | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | PENDING | PENDING | HARDWARE | Client `/learn/nutrition-targets` + Indian IFCT presets (`stage3_nutrition_learn_test.dart` 3/3); Trainer nutrition assignment in Client 360 verified (`trainer_workspace_test.dart`) |
| Learn Hub & 110 Articles | VERIFIED | N/A | VERIFIED | VERIFIED | VERIFIED | PENDING | PENDING | N/A | Searchable 110+ articles, account-scoped persistent bookmarks, profile-backed Calculators + Apply |
| FORGE Connect (`/space`) | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | PENDING | PENDING | HARDWARE | Sticky composer above keyboard, `+ Attachment Sheet`, long-press reactions, quoted replies w/ offline retry preservation, cursor pagination (`before`/`limit`), `socket_io_client` reconnect, client Weekly Check-Ins (`forge_connect_test.dart` 1/1); live mic/camera capture awaits physical device |
| Trainer Shell, 360, Notes, Studio | N/A | VERIFIED | VERIFIED (`0031`) | VERIFIED | VERIFIED | PENDING | PENDING | N/A | Live `Today`, searchable `Roster`, 7-tab `Client 360`, PostgreSQL `TrainerClientNote`, `Program Studio` + `Templates` + Co-Pilot, Check-in review, PT Calendar (`trainer_workspace_test.dart` 1/1; `coaching-space.e2e-spec.ts` 1/1) |

## Completed Milestones & Next Action
- **Milestone 0+1 Verified (`28b9275`):** `forge-backend` `0030_otp_purpose` + `tsc --noEmit` + `npm run build` + `app.e2e-spec.ts` (`5/5`); `forge-app` `flutter analyze` (`0` issues) + `flutter test` (`45/45`); `iPhone 17` visual check.
- **Milestone 2 Verified (`94b04cc`):** Stage A Client Training Core (`onboarding_flow_test.dart` `7/7`, `stage2_workout_engine_test.dart` `6/6`, `full_walkthrough_test.dart` `1/1`, `flutter analyze` `0` issues, `forge-backend` `tsc` + `build`).
- **Milestone 3 Verified (`09cca61`):** Learn Hub, Profile Calculators, Bookmarks, Indian IFCT Presets, Barcode lookup, Server Targets (`stage3_nutrition_learn_test.dart` `3/3`, `flutter analyze` `0` issues).
- **Milestone 4–5 Verified (`78d9a7b`):** Migration `0031_trainer_notes_checkins` (`TrainerClientNote`, `ClientCheckIn`, `TrainerProgramTemplate`), `coaching-space.e2e-spec.ts` (`1/1`), `m5-m6-intelligence-hrms-bi.unit.spec.ts` (`10/10`), and mobile `TrainerMainShell` (`trainer_workspace_test.dart` `1/1`).
- **Milestone 6–7 Verified:** Reconstructed `SpaceTab` (`FORGE Connect`) for Client & Trainer, cursor pagination `before`/`limit`, account-scoped `OfflineVault.saveSpaceOutbox`, `AiFormCoachScreen` Obsidian theme & Coach sharing (`forge_connect_test.dart` `1/1`, `flutter analyze` `0` issues).
- **Next implementation action:** Final Level 4 Sequential Release Verification — `forge-backend` (`tsc`, `build`, unit + full sequential E2E suite on `forge_test`), `forge-owner-web` build, `forge-app` (`flutter analyze`, full `flutter test --no-pub -j 1`), live `iPhone 17` Simulator build + Client/Trainer screenshots via `xcrun simctl io`, Android CLI `flutter build apk --release`, and `FORGE_CODEX_REVIEW.md`.
