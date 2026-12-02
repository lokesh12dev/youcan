# FORGE FITNESS — Implementation Status Ledger

**Last Updated:** 2026-12-02  
**Active Phase:** Phase 1 — Individual-User Pilot (Stages 1–2 complete; Stage 3 next)

---

## Stage Summary

| Stage | Scope | Status |
| :--- | :--- | :--- |
| **Stage 1** | Secure Foundation | `IMPLEMENTED AND VERIFIED` (Backend + Flutter client automated suite + Web build verified; native APK offline JARs & iOS Xcode build not runnable in this environment) |
| **Stage 2** | Core Workout Engine | `IMPLEMENTED AND VERIFIED` (Backend `workouts` API + Prisma migration `0003` + encrypted offline drafts/sync + real Home analytics, plans, live runner, rest timer, PRs & progressive overload verified in tests & web release build; native Android/iOS binary compilation pending host SDKs) |
| **Stage 3** | Nutrition System | `PARTIALLY IMPLEMENTED` (User-scoped `FoodLog` CRUD + `clientId` idempotent sync + encrypted offline vault + Home calendar per-day integration; full DB/search/barcode/recipes nutrition accuracy pending Stage 3) |
| **Stage 4** | Exercise Library (4,500 catalog curation) | `PARTIALLY IMPLEMENTED` (`467` stale rows in `dev.db`; full 4,500-row deduplication & metadata pending Stage 4) |
| **Stage 5** | Learn & Validated Tools | `INCORRECT IMPLEMENTATION` (broken calculators & minimal static/seeded content pending Stage 5) |
| **Stage 6** | Design System & Navigation | `PARTIALLY IMPLEMENTED` (`IndexedStack` tab state preservation & `390×844` overflow fixes in Stage 1; full design tokens, themes, and Inbox vs Space finalization pending Stage 6) |
| **Stage 7** | Gym Discovery | `INCORRECT IMPLEMENTATION` (nullable fee / zero-occupancy schema applied in Stage 1, but `dev.db` still holds legacy 1,713-row seed with unmerged `gymasset copy` pending Stage 7) |
| **Stage 8** | Real AI Form Coach | `MOCK DATA` (Honest `Form Simulator (Stage 8 Pending)` UI driving `FormAnalyzer` math pending real camera & pose inference in Stage 8) |
| **Stage 9** | Messaging, Trainer & Owner Expansion | `INTENTIONALLY DEFERRED` (Server-side `PilotFeatureGuard` returns `403` when `ENABLE_PHASE2_WORKSPACES=false`; client role-switcher & Space messaging removed in Stage 1) |

---

## Stage 1 — Verification Record (2026-12-02)

### Pre-Recovery Backups
- `.backups/pre_recovery_2026-12-02.tar.gz` (`3.7M`, source snapshot prior to Stage 1 recovery)
- `.backups/dev.db.pre_recovery.bak` (`1.1M`, pre-recovery SQLite snapshot)

### Controls Implemented & Verified

| Component | Status | Verification Evidence |
| :--- | :--- | :--- |
| Default-deny JWT auth, token revocation (`tokenVersion`), fail-closed login/Google, strict `CLIENT` signup & rate limiting | `IMPLEMENTED AND VERIFIED` | `forge-backend` `npm run test:e2e` against `DATABASE_URL="file:./test.db"`: `GET /auth/me`, `/exercises`, `/gyms`, `/learn/food-logs`, `/form/sessions` return `401` unauthenticated; `/auth/register` rejects `TRAINER`/`OWNER` (`403`), bad invite (`400`), duplicate email (`409`), creates `CLIENT` (`201`); `/auth/login` rejects wrong password (`401`); `/auth/google` fails closed (`401`) without `GOOGLE_CLIENT_ID`; `/auth/otp/request` rejects `WHATSAPP`/`SMS` (`400`), hashes Email OTP codes in `OtpCode.codeHash`, locks after 5 bad `/auth/otp/verify` attempts (`401`), enforces `@RateLimit(5, 60)` (`429`); `/auth/logout` revokes prior JWT (`401`). |
| Per-user resource ownership, idempotent sync & cascade deletion | `IMPLEMENTED AND VERIFIED` | Backend E2E verified `FoodLog` create + idempotent `clientId` upsert, cross-user `clientId` collision `403`, cross-user `PATCH`/`DELETE` `403`, `FormSession` & `ExerciseFeedback` isolation, and `DELETE /auth/me` cascading deletion (`FoodLog`, `FormSession`, `ExerciseFeedback` counts -> `0`). |
| Phase 2 Coaching & Gym Management pilot gate | `IMPLEMENTED AND VERIFIED` | `PilotFeatureGuard` (`ENABLE_PHASE2_WORKSPACES=false`) returns `403` on `/space/messages`, `/space/trainer/roster`, and `/owner/overview` even for direct DB `OWNER` rows; `/api/v1/health` reports `pilotPhase: 1, phase2WorkspacesEnabled: false`. |
| Database schema & migrations (`dev.db` untouched by tests) | `IMPLEMENTED AND VERIFIED` | `prisma/migrations/0001_baseline` and `0002_stage1_security_and_ownership` applied; `prisma migrate status` reports `Database schema is up to date!` on both `dev.db` and `test.db`. Post-E2E `dev.db` counts unchanged (`users=3`, `food=0`, `gyms=1713`, `exercises=467`). |
| Encrypted offline storage (`SecureTokenStore` + `OfflineVault`) & `SyncService` | `IMPLEMENTED AND VERIFIED` | `stage1_offline_vault_test.dart` closes and reopens encrypted `hive_ce` (`HiveAesCipher` + 32-byte key in `SecureTokenStore`) on disk (`Directory.systemTemp`), verifying session, preferences, user-scoped `FoodLog` isolation, `wipeUserData`, offline `ADD_FOOD`/`DELETE_FOOD` outbox replay, local draft cancellation, and `401` `UnauthorizedException` propagation. |
| Flutter Auth UI, `Keep me signed in` restart behavior, 5-tab `IndexedStack`, & `390×844` layout | `IMPLEMENTED AND VERIFIED` | `widget_test.dart` and `full_walkthrough_test.dart` verify phone viewport `390×844` with zero Flutter render exceptions (after fixing horizontal `Wrap`/`Flexible` responsiveness in `HomeTab`, `ExercisesTab`, and `AiFormCoachScreen`), `401`/network fail-closed behavior, 72-byte bcrypt check, restart persistence conditional on opt-in, `IndexedStack` state preservation across tabs, deferred `Inbox`, `Settings` privacy sync & sign-out token clearance. |
| Apple/Google Sign-In buttons (Flutter) | `UI ONLY` | Preview controls in `AuthView` display notice banner without making auth API calls or bypassing authentication. |
| Password reset (`Forgot password?`) | `NOT IMPLEMENTED` | Displays unavailability notice; no backend password-reset flow exists yet. |
| Platform security config & permissions | `IMPLEMENTED BUT UNVERIFIED` | `AndroidManifest.xml` (`allowBackup="false"`, `network_security_config.xml` permitting cleartext only for loopback `localhost`/`127.0.0.1`/`10.0.2.2`) and `ios/Runner/Info.plist` (`NSAllowsArbitraryLoads=false`, `NSAllowsLocalNetworking=true`) updated cleanly; on-device Android/iOS runtime verification pending native toolchain run. |

### Latest Exact Command Outputs (2026-12-02)

1. Backend Typecheck, Build, Migration Status & Isolated E2E (`forge-backend/`):
   - `./node_modules/.bin/tsc --noEmit` → exit `0`
   - `npm run build` (`nest build`) → exit `0`
   - `./node_modules/.bin/prisma migrate status` (`dev.db` and `DATABASE_URL="file:./test.db"`) → `2 migrations found in prisma/migrations`, `Database schema is up to date!`
   - `npm run test:e2e` (`DATABASE_URL="file:./test.db" NODE_ENV=test jest --config ./test/jest-e2e.json --runInBand`) → `Test Suites: 1 passed, 1 total`, `Tests: 5 passed, 5 total` (`1.754 s`)
2. Flutter Static Analysis & Full Test Suite (`forge-app/`):
   - `flutter analyze --no-pub` → `No issues found! (ran in 2.1s)`
   - `flutter test --no-pub --reporter expanded` → `00:06 +14: All tests passed!` (`form_analyzer_test.dart` [4], `stage1_offline_vault_test.dart` [3], `widget_test.dart` [6], `full_walkthrough_test.dart` [1])
3. Flutter Builds (`forge-app/`):
   - `flutter build web --release --no-pub` → `✓ Built build/web` (`29.7s`)
   - Android offline Gradle check (`JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ./android/gradlew -p android assembleDebug --offline --console=plain`) → `BUILD FAILED` at `:app:compileDebugKotlin` (`53 actionable tasks: 7 executed, 46 up-to-date`) due to uncached `io.flutter:armeabi_v7a_debug` and `io.flutter:x86_64_debug` JARs in offline mode; `flutter build apk --debug --no-pub` timed out after 90s waiting on Gradle task execution.
   - iOS build → Not runnable in this environment (`xcodebuild` reports active developer directory is CommandLineTools without full Xcode; `pod` not found).

### Known Operational Notes Before Next Stage
- Pre-recovery background servers (`PID 70245` `node .../forge-backend/dist` on port 3030 and `PID 70467` Dart web process on port 8080) were still observed running from before Stage 1 edits and should be stopped/restarted before manual live testing against updated builds.
- `forge-backend/prisma/dev.db` still contains the legacy `467` exercise seed and `1,713` gym rows with legacy fee values until Stages 4 and 7 curate and replace them (new Stage 1 `seed.ts` sets `monthlyFeeInr: null`).

---

## Stage 2 — Verification Record (2026-12-02)

### Capabilities Implemented & Verified

| Component | Status | Verification Evidence |
| :--- | :--- | :--- |
| Stage 2 Prisma Schema & Migration | `IMPLEMENTED AND VERIFIED` | Added `WorkoutPlan`, `WorkoutPlanExercise`, `WorkoutSession`, `WorkoutSessionExercise`, and `WorkoutSet` via `prisma/migrations/0003_stage2_workout_engine/migration.sql` with cascading deletes and `clientId` uniqueness. Applied cleanly to both `dev.db` and `test.db` (`3 migrations found`, `Database schema is up to date!`). Post-E2E `dev.db` counts unchanged (`users=3`, `workouts=0`, `plans=0`, `food=0`, `gyms=1713`, `exercises=467`). |
| Backend Workouts API (`src/workouts/`) | `IMPLEMENTED AND VERIFIED` | `stage2-workouts.e2e-spec.ts` verified default-deny `401`, idempotent `clientId` upserts for plans/sessions, strict cross-user `403` isolation (`GET`/`PATCH`/`DELETE` & `planId` link protection), preserving historical sessions (`planId=null`) when a plan is deleted, working-set vs warmup exclusion, MET calorie estimation (`REST = 0 kcal`), `/workouts/prs` Epley 1RM & progressive overload math, and `DELETE /auth/me` cascading deletion. |
| Pure Workout Analytics & Overload Engine | `IMPLEMENTED AND VERIFIED` | `stage2_workout_engine_test.dart` verified ISO-8601 week calculation (Dec 1, 2026 → Week 49), Epley `1RM` (`80×8` → `101.3`), MET burn, warmup exclusion, day state classification (`completed`, `rest`, `planned`, `incomplete`, `future`), week-over-week volume comparisons without division by zero, `Metric`/`Imperial` weight conversions, PR detection, and progressive overload rules (`+2.5 kg` vs `+1 rep`). |
| Encrypted Active Draft Recovery & Offline Sync | `IMPLEMENTED AND VERIFIED` | Extended `OfflineVault` (`forge_workouts_v1`, `forge_workout_plans_v1`, `forge_workout_draft_v1`) under 256-bit AES encryption and `SyncService` coalesced outbox (`UPSERT_WORKOUT`, `DELETE_WORKOUT`, `UPSERT_PLAN`, `DELETE_PLAN`). `stage2_workout_engine_test.dart` proved active draft survival across `OfflineVault` close/reopen and idempotent online replay + offline deletion. |
| Approved Home Dashboard Integration, Runner, Plans & History/PRs | `IMPLEMENTED AND VERIFIED` | `HomeTab` matches the approved FORGE dashboard card structure (`Hi, <Name>`, live date/time, motivational quote, `+ Log workout`, `Your week` with `<` `>` week navigation + `Week XX` jump, 7-day calendar strip, `Sets` / `kcal Burned` / `kcal Eaten` / `Duration`, per-day Food Log, `Weekly insight` 7-day lime duration bars) wired strictly to real DB/vault records. `WorkoutSessionScreen` provides live stopwatch + rest countdown timer + overload hints + draft resume + edit mode; `WorkoutPlansScreen` & `WorkoutHistoryScreen` manage splits, edits, repeats, and PRs. `full_walkthrough_test.dart` verified all flows at `390×844` with zero overflow errors. |
| Settings Unit Switcher (`kg` / `lb`) | `IMPLEMENTED AND VERIFIED` | Added `Workout Weight Units` (`METRIC` / `IMPERIAL`) toggle in `SettingsTab`, verified syncing `preferredUnits` in `full_walkthrough_test.dart`. |

### Latest Exact Command Outputs (2026-12-02)

1. Backend (`forge-backend/`):
   - `./node_modules/.bin/tsc --noEmit` → exit `0`
   - `npm run build` (`nest build`) → exit `0`
   - `./node_modules/.bin/prisma migrate status` (both `dev.db` and `test.db`) → `3 migrations found in prisma/migrations`, `Database schema is up to date!`
   - `npm run test:e2e` (`DATABASE_URL="file:./test.db" NODE_ENV=test`) → `Test Suites: 2 passed, 2 total`, `Tests: 8 passed, 8 total` (`1.755 s`: `stage2-workouts.e2e-spec.ts` + `app.e2e-spec.ts`)
2. Frontend (`forge-app/`):
   - `flutter analyze --no-pub` → `No issues found! (ran in 2.2s)`
   - `flutter test --no-pub -j 1 --reporter expanded` → `00:22 +18: All tests passed!` (`full_walkthrough_test.dart` [1], `widget_test.dart` [6], `form_analyzer_test.dart` [4], `stage2_workout_engine_test.dart` [4], `stage1_offline_vault_test.dart` [3])
   - `flutter build web --release --no-pub` → `✓ Built build/web` (`21.6s`)
   - Native Android APK & iOS IPA builds remain unverified on this host (unchanged from Stage 1: offline Gradle lacks cached ABI JARs; Xcode/CocoaPods missing for iOS).
