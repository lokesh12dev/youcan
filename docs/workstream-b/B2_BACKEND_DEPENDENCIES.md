# B2.11 — BACKEND DEPENDENCY HANDOFF

Date: 2026-12-05  
Owner: Workstream B (Flutter) → Workstream A (NestJS/Prisma)  
Rule: the Flutter app must not invent persistence. Every item below is either
**already verified** against the running contract or **explicitly
unavailable** in the UI until the proposed contract ships.

Machine-readable copy: [`backend_dependencies.json`](backend_dependencies.json).

---

## 1. Contracts the app already uses (verified)

| Feature | Endpoint | Notes |
|---|---|---|
| Session/profile | `GET /auth/me`, `PATCH /auth/me` | `PATCH` accepts only `name`, `hidePhoneNumber`, `preferredUnits`, `preferredTheme`. |
| Exercise catalog | `GET /exercises?section=&muscleSection=&q=&limit=` | 467 rows in `dev.db`; `assetId`, `primaryMuscles`, `targetZones`, `warningZones`, `analysis` present. |
| Workout plans | `GET/POST/PATCH/DELETE /workouts/plans` | `splitType`, `scheduledWeekdays`, `notes`, `exercisesJson`. |
| Workout sessions | `GET/POST/PATCH/DELETE /workouts/sessions` | `status` includes `PLANNED`, `IN_PROGRESS`, `COMPLETED`, `REST`; sets carry `rpe`. |
| Personal records | `GET /workouts/prs` | Derived server-side. |
| Programs | `GET /learn/workouts` | 3 real `WorkoutProgram` rows; response includes `exercisesJson` as a JSON string. |
| Articles / diet plans / recipes | `GET /learn/articles`, `/learn/diet-plans`, `/learn/recipes` | Public catalog; recipes have no image column. |
| Food logs | `GET/POST/PATCH/DELETE /learn/food-logs` | Per-user, `loggedDate` is `YYYY-MM-DD`. |
| Form sessions | `POST/GET /form/sessions` | Stores results only; no on-device inference results are fabricated. |
| Messaging | `GET/POST /space/messages` | **Guarded by `@Phase2Only()`** — unavailable while `ENABLE_PHASE2_WORKSPACES=false`. |

---

## 2. Missing contracts

Each proposal is a suggestion, not an existing route. Field names are chosen
to match Prisma conventions; Workstream A may adjust them as long as the
Flutter model is updated at the same time.

### D1 — Onboarding profile fields (high priority)

**Blocked screens:** B2.2 onboarding (goal, birthday, height, weight,
experience, equipment, frequency), profile summary, Home personalisation.

**Current state:** `User` already has `avatarUrl` in `prisma/schema.prisma`,
but `UpdateProfileDto` does not expose it, and none of the onboarding fields
exist on `User`.

**Proposed `PATCH /auth/me` additions:**

```jsonc
{
  "avatarUrl": "https://…/avatar.webp",   // optional, https only, <= 2048 chars
  "birthday": "1996-04-18",               // optional, ISO date, age >= 13
  "heightCm": 178.5,                      // optional, 80–250
  "weightKg": 74.2,                       // optional, 25–350
  "experienceLevel": "BEGINNER",          // BEGINNER | INTERMEDIATE | ADVANCED
  "trainingGoal": "MUSCLE_BUILDING",      // FAT_LOSS | MUSCLE_BUILDING | STRENGTH | ENDURANCE
  "equipmentAccess": ["GYM", "DUMBBELLS"],// GYM | HOME | DUMBBELLS | BODYWEIGHT
  "trainingDaysPerWeek": 4,               // 1–7
  "onboardingCompletedAt": "2026-12-05T09:00:00.000Z"
}
```

`GET /auth/me` must return the same fields. A migration is required (no
`db push`-only change). Until then the Flutter onboarding stores these values
**on device only** and labels them “Saved on this device — profile sync
pending”.

**Flutter fallback implemented (B2.2):**

- `lib/visual/screens/onboarding/onboarding_flow.dart` — six steps
  (goal, experience, equipment, schedule, body, avatar) plus review.
- `lib/models/onboarding_profile.dart` — device-local shape:
  `goal`, `experience`, `equipment[]`, `daysPerWeek`, `preferredWeekdays[]`,
  `birthday`, `heightCm`, `weightKg`, `artworkAvatarId`, `skipped`,
  `completed`, `completedAt`, `pending`.
- `lib/core/storage/offline_vault.dart` — encrypted Hive box
  `forge_onboarding_v1`, key `onboarding_<userId>`, included in
  `wipeUserData`.
- `name` and `preferredUnits` are real `PATCH /auth/me` fields and are queued
  as `UPDATE_PREFS` when offline; the other fields never leave the device.
- `artworkAvatarId` identifies one of six bundled FORGE portraits. It is
  **not** `avatarUrl` and must not be mapped to it.

### D2 — Avatar upload (high priority)

**Blocked screen:** avatar chooser finishing step.

The reference chooser uses six stock portraits. The app must not pretend a
stock face is the member's photo. Two acceptable options:

1. `POST /auth/me/avatar` — `multipart/form-data`, field `file`, max 2 MB,
   `image/jpeg|png|webp`, returns `{ "avatarUrl": "…" }`; or
2. Client uploads to the approved Cloudinary account and sends the resulting
   `avatarUrl` through D1.

No stock portrait is persisted as the user's avatar.

### D3 — Nutrition targets (high priority)

**Blocked screens:** B2.8 nutrition rings (“remaining”, “goal”), Home macro
summary.

`DietPlan` is a global catalog; there is no per-user assignment or target
snapshot. Proposed:

- `GET /learn/nutrition-targets` → `{ calories, proteinGrams, carbsGrams, fatsGrams, waterMl, source, updatedAt }`
- `PUT /learn/nutrition-targets` with the same body (user-owned).
- Optional: `POST /learn/diet-plans/:id/assign` snapshots the plan values into
  the user target row so later catalog edits do not rewrite history.

Without this, the UI shows only consumed totals and labels goals “Not set”.

### D4 — Barcode / label / photo food recognition (explicitly unavailable)

**Blocked screens:** B2.9 scanner.

- `GET /foods/barcode/:code` → product name, brand, serving size, per-serving
  calories/protein/carbs/fat. A free catalog (e.g. Open Food Facts) may be
  proxied only after approval; no paid provider is assumed.
- `POST /foods/label` (multipart image) → structured macros. Requires an OCR
  provider and a cost decision.
- `POST /foods/recognize` (multipart image) → detected items. Requires a
  vision model and a cost decision.

The scanner UI ships with these actions visibly disabled and a “Backend
contract not available” explanation. Manual food logging remains fully
functional.

### D5 — Nutrition assistant (explicitly unavailable)

**Blocked screen:** B2.9 assistant panel.

Proposed `POST /assistant/messages` `{ message, context? }` → `{ reply, citations? }`
plus `GET /assistant/messages?since=`. Requires an LLM provider, API key,
rate limits, moderation and retention policy. No client-side key, no mock
reply.

### D6 — Achievements (client-derivable, no new API required)

Streaks, PR counts and “best day” can be derived from `/workouts/sessions` and
`/workouts/prs`. A server endpoint is only needed if achievements must be
shared or awarded retroactively. The UI will label derived badges as
“calculated from your logged sessions”.

### D7 — Program detail / assignment (medium priority)

`GET /learn/workouts` returns the list; there is no
`GET /learn/workouts/:id` and no assignment table. Proposed:

- `GET /learn/workouts/:id` → program + parsed `exercises` array.
- `POST /workouts/plans/from-program` `{ programId, scheduledWeekdays[] }` →
  creates a real user `WorkoutPlan` from the program template.

Until then the app renders program details from the list payload and creates
plans through the existing `POST /workouts/plans` only.

### D8 — Exercise media delivery (medium priority)

Exercise rows expose `videoPath` (local/stream path) but no poster image or
CDN URL. Recipes have no image column. Proposed optional fields:

- `Exercise.thumbnailUrl` (https, nullable)
- `Recipe.imageUrl` (https, nullable)
- `WorkoutProgram.coverImageUrl` (https, nullable)

The app keeps its bundled reference crops and icon fallbacks; Cloudinary is
never a startup dependency.

### D9 — Trainer / Owner workspace (deferred)

`/space/*` is `@Phase2Only()`. Owner web console and trainer roster endpoints
must not be exposed to CLIENT users. Stage 2 only inspects these surfaces;
no financial or Phase 8 mutation is added.

---

## 3. UI behaviour while a contract is missing

| Missing item | What the user sees |
|---|---|
| D1 fields | Collected, stored in the encrypted local vault, labelled “device only”. |
| D2 avatar | Initials tile + “Photo upload not available yet”. Stock avatars are selectable as **app artwork only**, never saved as the account photo. |
| D3 targets | Consumed macros only; goal rings show “Goal not set”. |
| D4 scanner | Disabled actions with an explicit reason. Manual logging works. |
| D5 assistant | Read-only explanation; input disabled. |
| D7 assignment | “Create plan” uses the existing plan editor; no fake assignment. |
