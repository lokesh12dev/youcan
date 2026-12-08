# CLAUDE.md — YOUCAN Engineering Instructions

This file contains persistent instructions for AI agents working on the YOUCAN (formerly FORGE FITNESS) codebase at `/Users/m.lokesh/Desktop/youcan`.

## Product Identity
- **Product**: YOUCAN (internal `forge*` names kept for signing/package compatibility)
- **User-facing**: All copy says **YOUCAN**
- **Design**: Obsidian (#0B0B0D) / Crimson (#E53945) premium identity; tokens in `forge-app/lib/visual/tokens/forge_visual_tokens.dart`

## Repository Map
- `forge-app/` — Canonical Flutter Client + Trainer app (primary target)
- `forge-backend/` — NestJS + Prisma + PostgreSQL API
- `forge-owner-web/` — Next.js Owner console (preserve)
- `app/` — Historical native Android reference only. **Never create a third app.**

## Execution Strategy (V6.0 — Priority Order)
1. **Client first** — Complete Nutrition gaps (V6.0 §14), then Train/Workout Engine (V6.0 §15-18)
2. **Trainer second** — Client 360, Program Studio, nutrition coaching, check-ins, appointments, form review
3. **Owner last** — ERP, member portal, analytics, studio ops
4. **Implementation-first**: 65% implementation, 20% UI/UX, 10% verification, 5% research
5. **Vertical slices**: Backend contract → Mobile UI → Persistence → Targeted verification → Ledger update
6. **Preserve working tree & Git history** — Investigate before overwriting

## Platform Rules
- **Xcode-first**: Use existing iPhone 17 simulator (`AD841D82-01AB-4AF9-B687-BE4B0C237A01`) and Flutter hot reload
- **Android emulators permanently prohibited** — No AVD creation, no emulator image downloads, no emulator UI inspection
- **Android built via Gradle/CLI only** — Compilation ≠ runtime verification
- **Storage protection**: >30 GiB normal; 15–30 GiB incremental; 10–15 GiB avoid heavy builds; <10 GiB source-level only; <5 GiB lightweight. One heavy build at a time
- **Never delete**: Source, git history, databases, media, signing credentials, working toolchains
- **Never launch/publish** to external stores without explicit user authorization

## Hard Invariants (Non-Negotiable)
1. **No fake data or silent fallbacks** — No mock workouts, calories, prices, occupancy, chat, form analysis; never fall back to authenticated session on 401/403/network failure during login/signup
2. **Server-side security first** — New routes authenticated by default (only explicit `@Public()` auth endpoints); derive `userId` from `@CurrentUser()`; never trust body/query identity; keep `ENABLE_PHASE2_WORKSPACES=false` outside isolated QA
3. **Database & test isolation** — Schema edits require Prisma migration; automated backend tests use isolated test database only; never reset user's dev database to make tests pass
4. **License hygiene** — Never copy GPLv3 `OpenNutriTracker` source into `forge-app/`; never use unofficial WhatsApp scraping for auth-critical work
5. **Offline integrity** — Never silently lose a mutation; outbox replay must be idempotent; financial/permission data stays server-authoritative; wiped on logout/account switch
6. **Honest status only** — NOT STARTED, PARTIAL, IMPLEMENTED — UNVERIFIED, VERIFIED — LIMITED CONDITIONS, VERIFIED, FAILED, BLOCKED, DEFERRED, NOT APPLICABLE

## Design & Quality Bar
- Every screen handles: loading, data, empty, partial, slow network, offline, error, permission denial, retry, success
- Real data only; no dead callbacks, fake success messages, placeholder content, hardcoded user records
- Safe areas, keyboard behavior, 390×844 phone layout, larger text, VoiceOver labels, 44pt touch targets

## Verification Gate (Milestones, Not Every Edit)
At release-candidate checkpoints, record actual outputs for:
1. `flutter analyze`, backend `tsc --noEmit`, `npm run build`
2. Targeted Flutter tests + backend unit/E2E on isolated DB
3. Success AND failure paths (bad password 401, duplicate signup 409, OTP lockout, cross-user 403, revoked sharing)
4. Restart persistence (session + data survive vault reopen)
5. Offline write → outbox → replay online without duplication; verify final server state
6. Authorization/cross-user isolation incl. trainer-private notes
7. Phone viewport layout check
7. Update execution ledger + `IMPLEMENTATION_STATUS.md` with evidence tied to checkpoint; state remaining defects

## Git Protection
- Never `git reset --hard` to historical checkpoints, `git clean -fdx`, force-push, switch branches destructively, or indiscriminately stage secrets/local assets/generated build output
- Inspect changes, stage deliberately

## Local Commands

```bash
# Flutter (forge-app)
flutter analyze --no-pub
flutter test --no-pub test/<target>_test.dart
flutter build ios --simulator --debug --no-pub --dart-define=FORGE_ENABLE_PHASE2=true
flutter run -d AD841D82-01AB-4AF9-B687-BE4B0C237A01   # existing iPhone 17

# Backend (forge-backend)
./node_modules/.bin/tsc --noEmit
npm run build
npm test
npx prisma migrate dev --name <name>    # schema changes: always emit a migration
npm run test:e2e                        # isolated test database only

# Android distribution (command line only)
flutter build apk --release
flutter build appbundle --release
```

## Current Checkpoint (V6.0 Start)
- **Branch**: `forge/master-integration` at commit `c6cf651`
- **Storage**: ~16 GiB free (incremental tier)
- **Nutrition (V5.2)**: Substantially complete — diary, catalogue (India-first 87 foods/134 servings/12 recipes), targets with trainer provenance, hydration, recipes, meal presets, grocery list, cook mode, recent/frequent foods, offline support
- **Train/Workout Engine**: Foundation complete — TrainScreen entry point, WorkoutSessionScreen (live runner with rest timer, plate calculator, PR detection), WorkoutPlansScreen (plan editor with split types, scheduled days), comprehensive domain models (WorkoutSessionRecord, WorkoutPlanRecord, ExercisePersonalRecord, WorkoutAnalytics, StarterWorkoutTemplates)
- **Known Pre-existing Issues** (from FORGE_V4_EXECUTION_STATE.md):
  - OTP lockout assertion (expected 401, got 201)
  - v43_fixes_test.dart runAsync deadlocks (2 tests)
  - Hive vault.close() hangs
  - Missing offline nutrition mutation
  - Backend worker shutdown warnings

## V6.0 Next Actions (Priority Order)
1. **Close Nutrition gaps** (§14): Grocery list integration with recipes/plans, diet-plan-to-diary, custom food/recipe builders, recipe serving calculation, saved meals, nutrition analytics, hydration enhancements, actual recipe videos, trainer sharing
2. **Build complete Train workspace** (§15): Today's workout, active workout, quick start, saved routines, custom workout builder, workout programs, exercise library, muscle explorer, favorites, history, PRs, warm-up/mobility/recovery, AI Form Coach
3. **Professional Workout Engine** (§16): Complete every major workout workflow — preview, live runner, exercise context, rest timer, utilities, session controls, completion
4. **Trainer workspace** (§17): Client 360, Program Studio, nutrition coaching, check-ins, appointments, form video review
5. **Connected workflows** (§18): Program assignment, coached workouts, nutrition targets, form review, check-ins, appointments, messaging