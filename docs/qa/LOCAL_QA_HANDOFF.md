# FORGE FITNESS — Local QA Portal Handoff (Isolated Pilot DB Only)

> **Scope & Safety:** These accounts exist **exclusively** in the local isolated `forge_pilot_verify` database (`127.0.0.1:5433/forge_pilot_verify`). `forge_dev`, Neon PostgreSQL, Render production, Clerk live auth, live payments, and live WhatsApp (`ENABLE_OPENWA_LIVE=false`) remain untouched.

## Local Services & Endpoints

| Surface | URL | Notes |
| --- | --- | --- |
| Android Mobile APK | `app/build/outputs/apk/debug/app-debug.apk` | Server URL configured as `http://10.0.2.2:3030/api/v1` |
| Backend API | `http://127.0.0.1:3030/api/v1` | Running on `forge_pilot_verify` with `ENABLE_PHASE2_WORKSPACES=true`, `ENABLE_OWNER_CONSOLE=true`, `ENABLE_OPENWA_LIVE=false` |
| Owner CRM Web Console | `http://127.0.0.1:3100` | Authenticated HttpOnly BFF cookie (`forge_owner_session`) |

---

## Verified Local QA Accounts

All accounts use the isolated QA password **`Forge@123`** (verified live via `POST /api/v1/auth/login` + `GET /api/v1/auth/portal-context`):

| Role / Portal | Email | Password | Expected Destination | Verified Organization Scope |
| --- | --- | --- | --- | --- |
| **CLIENT** | `lokesh@forgefitness.app` | `Forge@123` | Native `ClientMainShell` (Home · Train · Learn · Inbox · Profile) | Individual Client (Owner CRM Web & Trainer endpoints return `403`) |
| **TRAINER** | `trainer@forgefitness.app` | `Forge@123` | Native `TrainerMainShell` (Today · Clients · Programs · Inbox · More) | Iron House Fitness Chennai (`TRAINER`) |
| **OWNER** | `owner@forgefitness.app` | `Forge@123` | Native Handoff card → Chrome `http://127.0.0.1:3100/owner/overview` via mandatory single-use S256 PKCE `#v=` exchange (or direct web login at `/login`) | Iron House Fitness Chennai (`OWNER`, All Branches) |
| **SALES_RECEPTION** | `reception@forgefitness.app` | `Forge@123` | Owner CRM Web Console (`http://127.0.0.1:3100/login` or handoff) | Iron House Fitness Chennai (`Adyar Flagship` branch-scoped) |
| **ACCOUNTANT** | `accountant@forgefitness.app` | `Forge@123` | Owner CRM Web Console (`http://127.0.0.1:3100/login` or handoff) | Iron House Fitness Chennai (All Branches accounting/finance) |

---

## Security & Routing Guarantees Verified

1. **Mandatory S256 PKCE + Single-Use Handoff (`POST /auth/web-handoff/code` & `/exchange`):**
   - Requests without valid 43–128 char S256 `codeChallenge` or matching `codeVerifier` are rejected (`400`/`401`).
   - Android transmits `codeVerifier` exclusively in the URL hash fragment (`#v=...`), never in query strings or server logs; `/handoff` immediately strips the URL fragment with `window.history.replaceState` before posting to `/api/auth/handoff`.
   - Origin mismatch is rejected (`403`); handoff code replay after redemption is rejected (`401`).
2. **Cold Restart & Account Switching Isolation:**
   - Restarting the Android app (`am force-stop` + relaunch) restores `TrainerMainShell` directly for `trainer@forgefitness.app` and `ClientMainShell` directly for `lokesh@forgefitness.app`.
   - Signing out clears cached auth/session state before re-authenticating another role so no Trainer data leaks into Client or vice versa.
