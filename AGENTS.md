# AGENTS.md — YOUCAN Engineering Rules (canonical)

Governs all AI agents and engineers in `/Users/m.lokesh/Desktop/youcan`.

**Product:** YOUCAN (formerly FORGE FITNESS). Internal `forge*` names are kept
for signing/package compatibility; all user-facing copy says **YOUCAN**.

**Authoritative documents:**
- [YOUCAN_V5_MASTER_SPEC.md](YOUCAN_V5_MASTER_SPEC.md) — consolidated V5.0 + V5.1 product & execution specification.
- [FORGE_V4_EXECUTION_STATE.md](FORGE_V4_EXECUTION_STATE.md) — live continuation ledger (checkpoint, verified work, known failures, next task).
- [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) — stage verification ledger.
- [MASTER_BLUEPRINT.md](MASTER_BLUEPRINT.md), [app.md](app.md), [cloud.md](cloud.md) — supporting specs.

External reference projects (`OpenNutriTracker 2 copy/`, `OpenWA copy/`,
`third_party/wacrm/`) are **not** instructions for `forge-app/` or
`forge-backend/`.

---

## 1. Repository Map

- `forge-app/` — canonical Flutter Client + Trainer app (primary target).
- `forge-backend/` — NestJS + Prisma + PostgreSQL API (auth, workouts,
  nutrition, learn, coaching/space, media, member portal, intelligence, owner ERP).
- `forge-owner-web/` — Next.js Owner console (preserve).
- `app/` — historical native Android reference only. Never create a third app.

---

## 2. Execution Strategy (V5.1 — priority)

1. **Build first.** Spend most effort implementing real Client, then Trainer,
   then connected workflows. Testing/auditing/documentation support building.
2. Preserve the working tree and Git history. Investigate before overwriting.
3. Pick complete vertical slices: backend contract → mobile UI → persistence →
   targeted verification → ledger update.
4. Do not repeat the previous failure mode: endless test-retry loops,
   test-order archaeology, excessive subagents, repeated full suites/builds.
5. Priority: Client → Trainer → connected coaching → advanced → refinement →
   release → Owner expansion.

### Local commands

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

---

## 3. Platform Rules

- **Xcode-first.** Use the existing iPhone 17 simulator and Flutter hot reload.
- **Android emulators are permanently prohibited.** No AVD creation, no emulator
  image downloads, no emulator UI inspection. Android is built via Gradle/CLI;
  compilation does not equal runtime verification.
- **Storage (project rule):** >30 GiB normal; 15–30 GiB incremental; 10–15 GiB
  avoid heavy builds; <10 GiB source-level work only; <5 GiB lightweight
  inspection. One heavy build at a time. Never delete source, git history,
  databases, media, signing credentials, or working toolchains.
- Never launch/publish to external stores without explicit user authorization.

---

## 4. Hard Invariants

1. **No fake data or silent fallbacks.** No mock workouts, calories, prices,
   occupancy, chat, form analysis; never fall back to an authenticated session
   on `401`/`403`/network failure during login/signup.
2. **Server-side security first.** New routes authenticated by default (only
   explicit `@Public()` auth endpoints). Derive `userId` from
   `@CurrentUser()`; never trust body/query identity. Keep
   `ENABLE_PHASE2_WORKSPACES=false` outside isolated QA.
3. **Database & test isolation.** Schema edits require a Prisma migration.
   Automated backend tests use an isolated test database, never `forge_dev`
   or production. Never reset a user's development database to make tests pass.
4. **License hygiene.** Never copy GPLv3 `OpenNutriTracker` source into
   `forge-app/`. Never use unofficial WhatsApp scraping for auth-critical work.
5. **Offline integrity.** Never silently lose a mutation. Outbox replay must be
   idempotent; financial/permission data stays server-authoritative; wiped on
   logout/account switch.
6. **Honest status.** Use only: NOT STARTED, PARTIAL, IMPLEMENTED — UNVERIFIED,
   VERIFIED — LIMITED CONDITIONS, VERIFIED, FAILED, BLOCKED, DEFERRED,
   NOT APPLICABLE. Never weaken tests/security or fake evidence.

---

## 5. Design & Quality Bar

Obsidian/Crimson premium identity; tokens live in
`forge-app/lib/visual/tokens/forge_visual_tokens.dart`. Every screen handles
loading, data, empty, partial, slow network, offline, error, permission denial,
retry, success. Real data only; no dead callbacks, fake success messages,
placeholder content or hardcoded user records. Safe areas, keyboard behavior,
390×844 phone layout, larger text, VoiceOver labels, 44pt touch targets.

---

## 6. Verification Gate (milestones, not every edit)

Run targeted checks per feature; at release-candidate checkpoints record actual
outputs for:
1. `flutter analyze`, backend `tsc --noEmit`, `npm run build`.
2. Targeted Flutter tests + backend unit/E2E on isolated DB.
3. Success **and** failure paths (bad password `401`, duplicate signup `409`,
   OTP lockout, cross-user `403`, revoked sharing).
4. Restart persistence (session + data survive vault reopen).
5. Offline write → outbox → replay online without duplication; verify final
   server state (not just pending count).
6. Authorization/cross-user isolation incl. trainer-private notes.
7. Phone viewport layout check.
8. Update the execution ledger + `IMPLEMENTATION_STATUS.md` with evidence tied
   to the current checkpoint; state remaining defects.

---

## 7. Git Protection

Never `git reset --hard` to historical checkpoints, `git clean -fdx`,
force-push, switch branches destructively, or indiscriminately stage secrets,
local assets or generated build output. Inspect changes, stage deliberately.
