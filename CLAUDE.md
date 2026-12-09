# CLAUDE.md — YOUCAN instructions for Claude agents

This file keeps Claude-specific guidance. The universal rules live in
`AGENTS.md`; the product specification lives in `docs/YOUCAN_MASTER_SPEC.md`.

## Read first

1. `AGENTS.md` (mandatory universal rules and invariants).
2. `docs/YOUCAN_MASTER_SPEC.md` (authoritative product scope).
3. `IMPLEMENTATION_STATUS.md` (implementation register).
4. `FORGE_V4_EXECUTION_STATE.md` (continuation ledger).

## Repository map

- `forge-app/` — canonical Flutter app (Client + Trainer + Pocket Owner).
- `forge-backend/` — NestJS + Prisma + PostgreSQL API.
- `forge-owner-web/` — Next.js Owner console (preserve).
- `app/` — historical native Android reference only; never a third app.

## Hard invariants (summary)

1. No fake data or silent fallbacks; missing data stays unknown, never zero.
2. Server-side authorization first; `userId` from the authenticated principal.
3. Schema changes need a Prisma migration; tests use the isolated test DB.
4. License hygiene (no GPLv3 OpenNutriTracker source in `forge-app/`).
5. Offline mutations are never silently lost; replay is idempotent.
6. Financial effects are transactional, balanced and idempotent.
7. Privacy: client health data, private notes and media only for authorized
   parties.
8. Honest statuses only; never mask failures or weaken tests to go green.

## Design and quality bar

Crimson Obsidian identity; real data only; every screen handles loading, data,
empty, partial, offline, error, permission denial, retry and success. 390×844
phone layout, safe areas, keyboard behavior, VoiceOver labels, 44pt targets.

## Local commands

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
npx prisma migrate dev --name <name>
npm run test:e2e   # isolated test database only

# Android distribution (command line only)
flutter build apk --release
flutter build appbundle --release
```

## Git policy

Active branch: `gemini/v9-master-construction`. `main` and
`forge/master-integration` are preserved history. Normal pushes only; no force
push; verify the remote SHA after pushing.

## Historical context

This project was built by Antigravity (V4), OpenCode (V5/V6.1), Claude Code
(V7/V8) and Gemini (V9). Preserve their legitimate work. The current ledgers,
not older reports, describe the actual state.
