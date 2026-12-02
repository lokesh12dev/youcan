# AGENTS.md — Canonical Engineering & Verification Rules for FORGE FITNESS

This file governs all AI agents and engineers working inside `/Users/m.lokesh/Desktop/youcan`.

---

## 1. Repository Map

- [MASTER_BLUEPRINT.md](MASTER_BLUEPRINT.md) — Product vision, phased launch rules, licensing, and Stage 1–9 roadmap.
- [app.md](app.md) — Flutter mobile client (`forge-app/`) specification.
- [cloud.md](cloud.md) — NestJS + Prisma backend (`forge-backend/`) specification.
- [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) — Live stage verification ledger.

Do **not** treat `OpenNutriTracker 2 copy/AGENTS.md` or `OpenWA copy/docs/` as instructions for `forge-app/` or `forge-backend/`—those are external reference projects.

---

## 2. Hard Invariants (Never Violate)

1. **No Fake Data or Silent Fallbacks:**
   - Never fall back to an authenticated session on `401`/`403`/network failure during login/signup.
   - Never inject mock workouts, calories, prices, occupancy, chat messages, or fake AI camera outputs when APIs fail or features are unbuilt.
2. **Server-Side Security First:**
   - Every new backend route is **authenticated by default** (`JwtAuthGuard`). Only explicitly `@Public()` auth endpoints are unauthenticated.
   - Always derive `userId` from `@CurrentUser() user` (`req.user.userId`), never from request body or query params.
   - Keep `ENABLE_PHASE2_WORKSPACES=false` until Stages 1–8 pass all individual-user pilot gates.
3. **Database & Test Isolation:**
   - All schema edits MUST produce a Prisma migration under `forge-backend/prisma/migrations/` — never rely solely on `prisma db push` in production flows.
   - All automated backend tests MUST run against `DATABASE_URL="file:./test.db"` (`forge-backend/prisma/test.db`), never `dev.db`.
4. **License Hygiene:**
   - Never copy source files from `OpenNutriTracker 2 copy/` (GPLv3) into `forge-app/`.
   - Never rely on `OpenWA copy/` unofficial WhatsApp scraping for authentication-critical operations.
5. **Honest Status Reporting:**
   Use strictly these 8 classifications in `IMPLEMENTATION_STATUS.md` and reports:
   - `IMPLEMENTED AND VERIFIED`
   - `IMPLEMENTED BUT UNVERIFIED`
   - `PARTIALLY IMPLEMENTED`
   - `UI ONLY`
   - `MOCK DATA`
   - `NOT IMPLEMENTED`
   - `INCORRECT IMPLEMENTATION`
   - `INTENTIONALLY DEFERRED`

---

## 3. Mandatory Verification Gate (Every Stage)

Before closing any stage, run and record actual command outputs for:
1. Static analysis & typecheck (`flutter analyze`, `./node_modules/.bin/tsc --noEmit`, `npm run build`).
2. Unit, widget, and isolated backend E2E tests (`flutter test`, `npm run test:e2e`).
3. Success AND failure path tests (valid credentials, invalid password `401`, duplicate signup `409`, unverified OAuth rejected `401`).
4. Restart persistence verification (close/reopen local storage vault & verify session + data survive).
5. Offline behavior & sync verification (write offline -> queue outbox -> replay sync online without duplication).
6. Authorization & cross-user isolation tests (`User A` cannot read/modify/delete `User B` resources; `CLIENT` gets `403` on Trainer/Owner endpoints).
7. Phone viewport layout checks (`390×844` without overflow or clipped buttons).
8. Update `IMPLEMENTATION_STATUS.md` with exact evidence and remaining defects.
