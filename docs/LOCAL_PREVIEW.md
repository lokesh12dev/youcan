# YOUCAN — Local Preview Guide

A reproducible local preview of the real YOUCAN stack: the NestJS/Prisma
backend, the Next.js Owner console and the canonical Flutter application
running on Flutter web. Everything talks to the same backend and the same
isolated preview database.

## URLs (defaults)

| Surface | URL |
| --- | --- |
| Client / Trainer app (Flutter web) | http://127.0.0.1:8080 |
| Owner console (Next.js) | http://127.0.0.1:3000 |
| Backend API | http://127.0.0.1:3030/api/v1 |
| Backend health | http://127.0.0.1:3030/api/v1/health |
| PostgreSQL | 127.0.0.1:5432 (database `forge_preview`) |

Role routing happens inside the app after sign-in; the same Flutter preview
serves Client, Trainer and Pocket Owner. The full Owner business console is
the Next.js app at port 3000.

## Commands

```bash
# Start everything (idempotent; never starts duplicates)
scripts/start-local-preview.sh

# Check what is running
scripts/local-preview-status.sh

# Stop only the services the preview started
scripts/stop-local-preview.sh
```

Logs and pid files live in `.local-preview/` (git-ignored).

Ports can be overridden with `YOUCAN_BACKEND_PORT`, `YOUCAN_OWNER_WEB_PORT`,
`YOUCAN_FLUTTER_WEB_PORT`, `YOUCAN_PG_PORT`, `YOUCAN_PREVIEW_DB`.

## Prerequisites

- Node.js + npm, Flutter SDK, PostgreSQL 16 (Homebrew `postgresql@16` here),
  Xcode + iPhone simulator for native runs.
- `forge-backend/node_modules` and `forge-owner-web/node_modules` installed.
- The preview database is created and seeded automatically on first start
  (migrations + base catalogue + QA accounts), which can take a few minutes.
  Later starts only apply pending migrations.

## Sign-in for QA

Synthetic accounts are created by `scripts/seed-preview-qa.mjs`. All use the
same locally generated QA password, stored in `scripts/.env.qa.local`
(git-ignored, owner-only permissions) and printed on first creation.

| Email | Org role | What it exercises |
| --- | --- | --- |
| client.qa@youcan.local | independent | Client app as a standalone fitness user |
| member.qa@youcan.local | MEMBER | Gym member with an active membership and assigned trainer |
| trainer.qa@youcan.local | TRAINER | Trainer workspace |
| owner.qa@youcan.local | OWNER | Owner console / Pocket Owner |
| reception.qa@youcan.local | SALES_RECEPTION | Reception desk operations |
| accountant.qa@youcan.local | ACCOUNTANT | Accounting workspace |
| inventory.qa@youcan.local | INVENTORY_MANAGER | Inventory / ERP workspace |
| hr.qa@youcan.local | HR_MANAGER | HR / payroll workspace |
| branch.qa@youcan.local | BRANCH_MANAGER | Branch management |
| auditor.qa@youcan.local | AUDITOR | Read-only audit access |

All QA passwords share one value. Never commit `.env.qa.local`; never reuse
these credentials outside local preview.

Owner console sign-in uses the same backend accounts.

## iPhone simulator

The native app runs on the existing simulator:

```bash
cd forge-app
flutter run -d 7587D95D-3CA4-4CCF-AC1F-A4D8D45FE150   # iPhone 18 Pro, booted
```

The iOS app reaches the backend at `http://localhost:3030` (see
`lib/core/config/app_config.dart`).

## Known browser vs native limitations

- **Form Coach / pose inference, camera capture, barcode scanning** need native
  camera and platform plugins; the browser preview shows an honest unavailable
  state instead of fake results. Use the iPhone simulator/physical device.
- Push notifications, secure hardware storage and share-sheet integrations are
  native-only.
- Flutter web is a debug build (`flutter run -d web-server`); hot reload can be
  triggered from the process owning `.local-preview/pids/flutter-web.pid`.
- If a native plugin blocks web compilation, do not fake its behavior; isolate
  the platform capability and keep native builds working.

## Database

- Preview: `forge_preview` (isolated QA data for the running preview).
- Development: `forge_dev`.
- Automated backend tests: `forge_test` only.

Never point destructive tests at the preview or development database. The
backend test E2E script uses its own isolated database.

## Troubleshooting

- **Port already in use:** the start script leaves foreign processes alone and
  prints their PID. Stop the other process yourself or override the port.
- **Backend unhealthy:** `.local-preview/logs/backend.log`.
- **Flutter compile errors:** `.local-preview/logs/flutter-web.log`.
- **Owner web errors:** `.local-preview/logs/owner-web.log`.
- **Database/seed errors:** `.local-preview/logs/seed.log`.
- **Postgres not running:** `brew services start postgresql@16`.
