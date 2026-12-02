# cloud.md — FORGE FITNESS Backend & Database Specification (`forge-backend/`)

**Last Updated:** 2026-12-02  
**Runtime:** NestJS v10 + TypeScript + Prisma ORM `5.22.0` + Express + Socket.IO  
**Global API Prefix:** `/api/v1`

---

## 1. Environment Variables & Secrets Policy

Defined in `forge-backend/.env` (never commit secrets or print them in logs/reports):

| Variable | Required? | Purpose |
| :--- | :--- | :--- |
| `DATABASE_URL` | **Yes** | `file:./dev.db` for local dev, `file:./test.db` for automated tests, PostgreSQL DSN in cloud prod. |
| `JWT_SECRET` | **Yes** | Minimum 32-char secret. Startup MUST throw an error if unset or weak (no hardcoded fallback secret). |
| `PORT` | No (default `3000`) | HTTP + Socket.IO listen port (`3030` in local `.env`). |
| `NODE_ENV` | No | `development` / `test` / `production`. Controls `devOtpPreview` visibility (strictly omitted in `production`). |
| `ENABLE_PHASE2_WORKSPACES` | No (default `false`) | Must remain `false` during solo pilot. When `false`, Trainer & Owner routes return `403 Forbidden`. |
| `GOOGLE_CLIENT_ID` | Only for Google Auth | Required to validate Google ID tokens via Google `tokeninfo`/OAuth verification; `/auth/google` fails closed (`401`/`501`) when unset. |
| `CORS_ORIGIN` | No | Comma-separated allowed origins in production (defaults to localhost dev origins when unset). |
| `OPENWA_BASE_URL` | Deprecated (Phase 2 eval only) | Disabled for authentication-critical OTPs per Stage 9 security policy. |

---

## 2. Authentication, Authorization & Isolation Architecture

1. **Default-Deny Global Guard (`APP_GUARD`):**
   - `JwtAuthGuard` runs globally across every HTTP controller.
   - Only `GET /api/v1/health`, `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/google`, `POST /api/v1/auth/otp/request`, `POST /api/v1/auth/otp/verify`, and public non-PII catalog reads explicitly marked `@Public()` (if applicable — user-owned endpoints MUST NEVER be `@Public()`) skip JWT auth.
2. **Token Revocation & Validation (`JwtStrategy`):**
   - JWT payload includes `{ sub: user.id, role: user.role, tv: user.tokenVersion }`.
   - `JwtStrategy.validate` loads the user from Prisma and verifies `user.tokenVersion === payload.tv`, immediately invalidating tokens after `POST /api/v1/auth/logout` or `DELETE /api/v1/auth/me`.
3. **Role Enforcement & Pilot Gate:**
   - Public `POST /api/v1/auth/register` **always creates `role = 'CLIENT'`** and rejects/ignores requests for `TRAINER` or `OWNER`.
   - `PilotFeatureGuard` blocks `/space/trainer/*` and `/owner/*` with `403 Forbidden` while `ENABLE_PHASE2_WORKSPACES !== 'true'`.
   - `RolesGuard` enforces `@Roles(...)` on privileged routes when Phase 2 is enabled, and checks gym ownership (`gym.ownerId === req.user.userId`) or trainer assignment (`membership.trainerId === req.user.userId`).
4. **Rate Limiting & Security Headers:**
   - Built-in `RateLimitGuard` throttles sensitive auth endpoints (`/auth/login`, `/auth/register`, `/auth/otp/request`, `/auth/otp/verify`) per IP + route.
   - Express middleware emits `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`.
5. **WebSocket Security (`SpaceGateway`):**
   - Validates Bearer JWT from Socket.IO `handshake.auth.token` or `Authorization` header on `handleConnection`; disconnects unauthenticated sockets immediately and binds `client.data.userId` from the verified token (never trusting client `join({ userId })`).
   - Rejects Phase 2 coaching messaging while `ENABLE_PHASE2_WORKSPACES !== 'true'`.

---

## 3. Database & Migration Strategy

- **Migrations:** All schema changes live in `forge-backend/prisma/migrations/`.
  - Development DB: `forge-backend/prisma/dev.db`
  - Isolated Test DB: `forge-backend/prisma/test.db` (reset and migrated before each E2E suite; `dev.db` is untouched by automated tests).
- **Stage 1 Schema Additions (`schema.prisma`):**
  - `User`: `tokenVersion Int @default(0)`, `hidePhoneNumber Boolean @default(true)`, `preferredUnits String @default("METRIC")`, `preferredTheme String @default("SYSTEM")`.
  - `OtpCode`: `codeHash` / `attempts Int @default(0)` (rate-limited, max 5 failed attempts locks OTP).
  - `FoodLog`: foreign key `userId -> User.id` (`onDelete: Cascade`), `clientId String? @unique` for idempotent offline sync, index `@@index([userId, loggedDate])`.
  - `FormSession`: foreign key `userId -> User.id` (`onDelete: Cascade`), index `@@index([userId, createdAt])`.
  - `ExerciseFeedback`: foreign key `userId -> User.id` (`onDelete: Cascade`), index `@@index([userId, exerciseId])`.
  - `Gym`: indexes `@@index([zone])`, `@@index([pinCode])`, `@@index([name])`.
  - `CrmLead`, `EquipmentItem`, `ErpTransaction`: proper `@relation` foreign keys to `Gym`.

---

## 4. API Endpoints (Stage 1 Scope)

- `GET /api/v1/health` (`@Public`) — returns `{ status: 'ok', pilotPhase: 1, phase2WorkspacesEnabled: false }` (no secrets).
- `POST /api/v1/auth/register` (`@Public`, rate-limited) — creates `CLIENT` user, returns JWT + user profile.
- `POST /api/v1/auth/login` (`@Public`, rate-limited) — verifies bcrypt password, returns JWT + user profile.
- `POST /api/v1/auth/google` (`@Public`, rate-limited) — verifies Google `idToken` against `GOOGLE_CLIENT_ID`; fails closed `401` if invalid/unconfigured.
- `POST /api/v1/auth/otp/request` (`@Public`, rate-limited) — creates expiring hashed OTP (no unofficial OpenWA call; `devOtpPreview` strictly suppressed in production).
- `POST /api/v1/auth/otp/verify` (`@Public`, rate-limited) — verifies OTP with max-5 attempt lock; issues JWT for `CLIENT`.
- `GET /api/v1/auth/me` (JWT) — returns current authenticated user profile.
- `PATCH /api/v1/auth/me` (JWT) — updates allowed profile fields (`name`, `hidePhoneNumber`, `preferredUnits`, `preferredTheme`).
- `POST /api/v1/auth/logout` (JWT) — increments `tokenVersion`, immediately revoking active JWTs.
- `DELETE /api/v1/auth/me` (JWT) — deletes authenticated user and cascades owned records.
- `GET /api/v1/learn/food-logs`, `POST /api/v1/learn/food-logs`, `PATCH /api/v1/learn/food-logs/:id`, `DELETE /api/v1/learn/food-logs/:id` (JWT, strictly scoped to `req.user.userId`, idempotent `clientId` upsert on `POST`).
- `GET/POST/PATCH/DELETE /api/v1/workouts/plans`, `GET/POST/PATCH/DELETE /api/v1/workouts/sessions`, `GET /api/v1/workouts/prs` (JWT, strictly scoped to `req.user.userId`, idempotent `clientId` upserts, atomic child set replacement, MET & 1RM calculations).
- `GET /api/v1/form/sessions`, `POST /api/v1/form/sessions` (JWT, strictly scoped to `req.user.userId`).
- `GET /api/v1/exercises`, `GET /api/v1/exercises/sections`, `GET /api/v1/exercises/:id`, `POST /api/v1/exercises/:id/feedback` (JWT, feedback strictly scoped to `req.user.userId`).
- `GET /api/v1/gyms`, `GET /api/v1/gyms/:id/competitors` (JWT).
- `GET /api/v1/space/*`, `POST /api/v1/space/*`, `GET /api/v1/owner/*`, `POST /api/v1/owner/*`, `PATCH /api/v1/owner/*` (JWT + `@Roles` + `PilotFeatureGuard` -> `403` during pilot).
