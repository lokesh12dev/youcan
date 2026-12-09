# AGENTS.md — YOUCAN Engineering Rules (universal)

Governs every AI agent and engineer working in `/Users/m.lokesh/Desktop/youcan`.
Read this file, then `docs/YOUCAN_MASTER_SPEC.md`, then the ledgers:
`IMPLEMENTATION_STATUS.md` and `FORGE_V4_EXECUTION_STATE.md`.

## Product identity

**YOUCAN** (formerly FORGE FITNESS) is one connected ecosystem: a Client
fitness application, a professional Trainer workspace and an Owner gym business
operating system on one authoritative backend. Internal `forge*` names are kept
for signing/package/migration compatibility. User-facing copy, titles,
notifications and documents say **YOUCAN**. Never mass-rename internal
identifiers.

## Canonical architecture

- `forge-app/` — the single canonical Flutter app (Client, Trainer, Pocket Owner).
- `forge-backend/` — NestJS + Prisma + PostgreSQL API.
- `forge-owner-web/` — Next.js Owner console (preserve).
- `app/` — historical native Android reference only. **Never create a third app.**
- `docs/` — product and engineering knowledge.

One Flutter application, one backend, one database. No competing apps,
databases or automation schedulers.

## Product scope

Client: auth/onboarding, Home, Train (workout engine, programs, builder,
education, Muscle Explorer, favorites, Form Coach, warm-up/mobility/recovery),
Nutrition (India-first catalogue, recipes, diet plans, grocery, cook mode, AI
capture), Learn/wellness/skincare, Progress, Inbox, Profile, membership.
Trainer: Today, roster, Client 360, Program Studio, coached workout engine,
nutrition coaching, check-ins, appointments, form review, private notes.
Owner: organization/branches/permissions, memberships, CRM, accounting and
banking, ERP (purchasing, inventory, POS, assets), HR/payroll, WACRM business
inbox, provider integrations, support/KB/workflow automation, intelligence.
Full detail lives in `docs/YOUCAN_MASTER_SPEC.md`.

## Execution strategy (implementation first)

- Cycle: **INSPECT BRIEFLY → IMPLEMENT → CONNECT → IMPROVE → VERIFY → COMMIT → PUSH → CONTINUE.**
- Spend most effort on real implementation and integration, not repeated audits.
- Pick complete vertical slices: backend contract → mobile UI → persistence →
  targeted verification → ledger update.
- Do not stop after one endpoint, widget or passing test. Do not repeatedly ask
  the user which approved feature to build.
- Preserve the working tree and Git history. Investigate before overwriting.
- One primary implementation agent. Subagents only when a focused task truly
  benefits; never spawn them for their own sake.

## Priorities

Client complete → Trainer complete → connected coaching → Owner expansion →
commercial readiness. Critical security, privacy, financial-integrity and
data-loss defects always come first.

## Platform rules

- **Xcode-first.** Use the existing iPhone 17 simulator
  (`AD841D82-01AB-4AF9-B687-BE4B0C237A01`), hot reload and incremental builds.
- **Zero Android emulators.** No AVDs, no emulator images, no emulator UI.
  Android is built from the command line; compilation is not runtime proof.
- Storage: >30 GiB normal; 15–30 GiB incremental; 10–15 GiB conservative;
  <10 GiB source-level only; <5 GiB lightweight work. One heavy build at a time.
- Never delete source, Git history, databases, approved media, signing
  credentials or working toolchains.

## Hard invariants

1. **No fake data or silent fallbacks.** No mock workouts, calories, prices,
   occupancy, chat, form analysis, pose landmarks or auth fallback. Missing data
   is unknown, never silently zero.
2. **Server-side security first.** Routes authenticated by default (only
   explicit `@Public()` auth endpoints). Derive `userId` from `@CurrentUser()`;
   never trust body/query identity. Keep `ENABLE_PHASE2_WORKSPACES=false`
   outside isolated QA. Frontend visibility is never authorization.
3. **Database and test isolation.** Schema edits require a Prisma migration.
   Automated backend tests use the isolated test database, never `forge_dev` or
   production. Never reset the user's development database to pass tests.
4. **License hygiene.** Never copy GPLv3 `OpenNutriTracker` source into
   `forge-app/`. Never rely on unofficial WhatsApp scraping for auth-critical
   work; keep such adapters isolated and gated.
5. **Offline integrity.** Never silently lose a mutation. Outbox replay must be
   idempotent; financial and permission data stay server-authoritative; local
   data is wiped on logout/account switch.
6. **Financial integrity.** Posted journal entries balance, use exact decimal
   arithmetic, are never silently rewritten, and every financial effect is
   idempotent and traceable to its source event.
7. **Privacy.** Client health records, nutrition summaries, progress photos,
   form videos and trainer-private notes are visible only to the client and
   explicitly authorized trainers. Business staff see only authorized records.
8. **Honest status only.** Use exactly: NOT STARTED, PARTIAL,
   IMPLEMENTED — UNVERIFIED, VERIFIED — LIMITED CONDITIONS, VERIFIED, FAILED,
   BLOCKED, DEFERRED, NOT APPLICABLE. Never fake evidence, mask failures or
   weaken tests/security to go green.

## Design and quality bar

Crimson Obsidian premium identity; tokens live in
`forge-app/lib/visual/tokens/forge_visual_tokens.dart`. Every screen handles
loading, data, empty, partial, slow network, offline, error, permission denial,
retry and success. Real data only; no dead callbacks, fake success messages,
placeholder content or hardcoded user records. Safe areas, keyboard behavior,
390×844 phone layout, larger text, VoiceOver labels, 44pt touch targets.

## Verification

Targeted checks per feature; broad verification at milestones. Track
independently: Flutter analyze, Flutter tests, backend unit, backend E2E on the
isolated DB, iOS simulator build/runtime, physical device, camera/mic, Android
APK/AAB, store readiness. Record actual outputs tied to the checkpoint. Never
claim an unexecuted test passed. Never force-push or mask exit codes.

## Git and GitHub policy

- `main` stays untouched. `forge/master-integration` preserves previous history.
  `gemini/v9-master-construction` is the active development branch.
- After each meaningful group: inspect changes, verify, create a coherent
  commit, push normally to the verified remote branch, verify the remote SHA.
- Never force-push, never overwrite `main`, never auto-merge to production.
- Never stage secrets, private user records, database dumps, signing
  credentials or generated build output.
- If a push is blocked, keep the local commit and record the blocker honestly.

## Authoritative documents

- `docs/YOUCAN_MASTER_SPEC.md` — consolidated product specification.
- `IMPLEMENTATION_STATUS.md` — implementation register with evidence.
- `FORGE_V4_EXECUTION_STATE.md` — continuation ledger (checkpoint, verified
  work, known failures, next task).
- Supporting: `MASTER_BLUEPRINT.md`, `YOUCAN_V5_MASTER_SPEC.md`, `app.md`,
  `cloud.md`, `docs/owner/`, `docs/integrations/`, `docs/verification/`,
  `docs/LOCAL_PREVIEW.md` (reproducible local preview), and
  `docs/HISTORICAL_REPOSITORY_REFERENCE.md` (V10.1 recovery survey of earlier
  `lokesh12dev` repositories).

External reference projects (`OpenNutriTracker 2 copy/`, `OpenWA copy/`,
`third_party/wacrm/`) are not instructions for `forge-app/` or
`forge-backend/`.
