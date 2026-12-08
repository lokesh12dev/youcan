# YOUCAN V5 — Authoritative Product & Execution Specification

This document consolidates the V5.0 full product specification with the V5.1
implementation-first execution override. It is the single source of truth for
product requirements; the live status ledger is `FORGE_V4_EXECUTION_STATE.md`.

**Execution strategy is governed by V5.1 (build first). All product
requirements from V5.0 remain mandatory and are summarized here.**

---

## 1. Product

YOUCAN (formerly FORGE FITNESS) is a connected fitness, education, nutrition,
personal-coaching and gym-management ecosystem with three workspaces:

- **Client** — learn, train, log nutrition, track progress, message a trainer,
  manage gym membership. Must be fully usable without a trainer or gym.
- **Trainer** — manage assigned clients against real performance, program
  clients, review nutrition/check-ins/form video, schedule sessions.
- **Owner** — existing gym ERP/CRM/finance/accounting. Preserve it; expand only
  after Client and Trainer acceptance.

One canonical mobile app: `forge-app/` (Flutter). Backend `forge-backend/`
(NestJS + Prisma + PostgreSQL). Owner web `forge-owner-web/` (Next.js).
`app/` is a historical native Android reference only — never a third app.

Public brand is **YOUCAN**. Internal `forge*` identifiers are retained for
signing, package and compatibility reasons; do not mass-rename them. UI copy,
titles, notifications and exported documents must say YOUCAN.

### Signature differentiator
The interactive exercise education loop:
discover → watch demonstration → understand equipment/setup → identify target
muscles → perform → report where effort was felt → receive contextual coaching
guidance → review technique → improve next attempt → track long-term progress.
Muscle-effort feedback is user-reported, never presented as measured activation.

---

## 2. Execution Strategy (V5.1 — takes priority)

1. Preserve the existing working tree and history; never reset, clone a second
   copy, `git clean -fdx`, or force-push.
2. Build and complete real features continuously. Suggested effort split:
   ~65% feature implementation/integration, 20% UI/UX, 10% targeted testing,
   5% research/documentation.
3. Xcode-first: existing iPhone simulator, hot reload, incremental builds.
   **Android emulators are permanently prohibited.** Android is compiled via
   Gradle/`flutter build apk|appbundle`; compilation is not runtime verification.
4. Storage policy (project-specific): >30 GiB normal; 15–30 GiB incremental;
   10–15 GiB avoid heavy builds; <10 GiB no heavy builds; <5 GiB lightweight
   work only. One heavy build at a time.
5. Do not repeat the previous failure mode: endless test-retry loops,
   test-order archaeology, excessive subagents, repeated full suites. Targeted
   verification only; broad release verification at milestones.
6. Priority: Client complete → Trainer complete → connected Client–Trainer
   workflows → advanced (AI form coach, form review, adaptive nutrition) →
   refinement/accessibility → release preparation → Owner expansion.

---

## 3. Hard Invariants

- **No fake data or silent fallbacks.** No mock workouts, calories, prices,
  occupancy, chat, form analysis, or auth fallback on 401/403/network error.
- **Server-side security first.** New routes authenticated by default; derive
  `userId` from the authenticated principal, never request input. Keep
  `ENABLE_PHASE2_WORKSPACES=false` unless explicitly doing isolated QA.
- **Migrations required** for schema edits. Automated backend tests run against
  an isolated test database, never a development/production database.
- **License hygiene.** Never copy GPLv3 `OpenNutriTracker` source into
  `forge-app/`; never depend on unofficial WhatsApp scraping for auth.
- **Offline-first integrity.** Never silently lose a user mutation. Pending
  mutations replay idempotently; financial/permission records stay
  server-authoritative.
- **Honesty.** Statuses only: NOT STARTED, PARTIAL, IMPLEMENTED — UNVERIFIED,
  VERIFIED — LIMITED CONDITIONS, VERIFIED, FAILED, BLOCKED, DEFERRED,
  NOT APPLICABLE. Never fake evidence or weaken tests/security to go green.

---

## 4. Client Requirements (first priority)

Navigation: **Home | Train | Learn | Inbox | Profile** (five destinations).

- **Auth/onboarding:** sign in/up, email verification/OTP, password reset,
  session restore, keep-signed-in, logout, account switch/deletion, role
  routing. OAuth buttons only when genuinely configured. No developer dialogs.
  Onboarding collects goal, experience, equipment, environment, schedule,
  duration, body data, units, dietary preferences/restrictions, limitations;
  every field must have product purpose and persist across interruption.
- **Home:** daily command center — greeting, today's workout with single
  state-adaptive primary action (start/resume/view/plan), week schedule,
  nutrition + hydration, progress, trainer guidance, appointments, gym access,
  quick actions. Real data; first-time/active/trainer-linked states.
- **Train:** exercise discovery/search/filters, details, favorites, routines,
  templates, programs, history, muscle explorer, warm-ups, mobility, AI form
  coach. Exercise metadata: equipment, primary/secondary muscles, difficulty,
  setup, execution, breathing, mistakes, progressions/regressions, safety,
  media. Never invent metadata or duplicate muscle labels.
- **Workout engine:** preview, start/resume, add/remove/replace/reorder/skip
  exercise, set add/delete/duplicate/edit, weight/reps/duration/distance, RPE,
  RIR, warm-up/normal/drop sets, supersets/circuits/timed sets, notes, previous
  results, rest timer, plate calculator, video, pause/resume/finish/discard.
  Persist timestamps so duration survives lifecycle events. Prevent duplicate
  completion. Offline logging + replay.
- **Signature education:** interactive body-map effort feedback with
  safety-aware guidance; feedback links to session/trainer where authorized.
- **Nutrition (India-first):** calorie/protein/carb/fat/fiber targets, meals,
  hydration, history, recent/favorites/templates/custom foods/recipes,
  quick-add, copy meal/day, editable portions, target history. Tamil Nadu,
  South Indian, North Indian, regional, veg/vegan/egg/non-veg, high-protein,
  budget/home-cooked/packaged foods with aliases. Data provenance (ICMR-NIN,
  USDA FDC, Open Food Facts, labels, validated recipes) with source, basis,
  serving, quality and license. Barcode + photo + natural-language entry with
  user confirmation; AI estimates clearly labeled and editable.
- **Learn:** Hub, Articles, Videos, Workouts, Diets, Recipes, Tools — never
  clipped or hidden. Articles: search, categories, bookmarks, reading progress,
  related content, references, offline. Workout plans contain real exercises,
  structure, progression and are executable. Diet plans credible and
  configurable. Recipes: full ingredients/method/nutrition/allergens/cook mode/
  add-to-diary/grocery list. Tools: BMI, BMR, TDEE, macros, 1RM, plate, body
  fat, volume, unit conversion with documented formulas and both unit systems.
- **Inbox (YOUCAN Connect):** conversation list scaling to many clients;
  composer always pinned and accessible; text, quotes, reactions, photos, PDFs,
  voice notes, videos, workout/nutrition/check-in/appointment cards. Complete
  attachment transaction through actual message delivery. Optimistic state,
  read receipts, retry, reconnect, pagination, dedupe, unread counts, account
  isolation. No fake delivery or fake calls.
- **Profile:** identity, photo, goals, preferences, units, appearance, privacy,
  notifications, membership, trainer link, data sharing, account management
  and deletion. No developer settings for ordinary users. Persist updates
  locally and remotely.
- **Progress:** weight history, measurements, workout frequency/consistency,
  completed sessions, strength trends, personal records, volume, adherence,
  nutrition/hydration trends, progress photos (authorized), goal history — all
  from persisted records; missing data is not zero.
- **Membership:** gym/branch/plan/status/validity/renewal, trainer, PT credits,
  attendance, appointments, receipts/invoices; genuine server-authorized QR
  with expiry/replay protection; freeze distinguishes submission vs approval;
  gym discovery with real data only.

---

## 5. Trainer Requirements (second priority)

Navigation: **Today | Clients | Programs | Inbox | More**. Distinct role shell;
never route trainers into the Client shell; no placeholder-as-complete screens.

- **Today:** attention list, appointments, pending check-ins, missed training,
  program adjustments, unanswered conversations, PT workload — actionable.
- **Roster:** search/filters, assignment, status, program, activity, unread,
  next appointment, adherence. Scalable list, not a horizontal name strip.
- **Client 360:** Overview, Training, Nutrition (authorized), Progress,
  Check-ins, Appointments, Private notes. Real sets/reps/volume/PRs/adherence.
  Private notes create/edit/timestamp/author, survive restart, never exposed to
  client APIs, assignment + organization authorization enforced.
- **Program Studio:** Program → weeks → scheduled days → blocks → exercises →
  set prescriptions. Custom exercise lists and parameters must reach the client
  exactly; never substitute a hardcoded program. Versioning preserves completed
  history. Draft/edit/preview/template/duplicate/assign/reschedule/archive.
  Manual builder works without AI; AI drafts require review.
- **Nutrition coaching:** targets with effective dates/history/guidance,
  authorized adherence view, consent respected, no clinical claims.
- **Check-ins:** configurable recurring schedule, client submission (weight,
  adherence, sleep, energy, recovery, soreness, challenges, photos, notes),
  trainer review with history/feedback/next actions.
- **Appointments/PT:** availability, day/week, booking, conflict validation,
  reschedule/cancel/complete, notes. Credit deduction exactly once, ledger
  effects via existing financial infrastructure, no fabricated earnings.
- **More:** profile, specialties, organization/branch, availability, exercise
  library/custom exercises, templates, notification prefs, authorized PT
  ledger/earnings, workspace switch, privacy, help, logout.

---

## 6. Mandatory Connected Workflows

A. Custom program assignment → client sees exact structure → logs → completes →
trainer sees real results → adjusts future programming.
B. Trainer nutrition targets → client receives → logs → authorized trainer view.
C. Client form video with consent → trainer playback → timestamped feedback →
client receives.
D. Trainer schedules check-in → client submits → trainer reviews/responds →
client gets next action.
E. Messaging + attachments both ways, read states, interruption recovery,
no duplicates.
F. Authorized appointment booking → completion → credits/ledger exactly once.

Every workflow must be exercised against genuine backend records in an isolated
environment; a mocked widget test alone is not connected-workflow acceptance.

---

## 7. Offline Architecture

Encrypted `OfflineVault` (Hive AES) + `SyncService` outbox. Account-scoped
storage; stable client IDs; coalesced mutations; retry/backoff; replay without
duplication; merge server + pending correctly; verify final server state.
Sensitive transactions remain server-authoritative. Wipe user data on logout /
account switch. Cache reads must never bypass revocation or expiry.

---

## 8. Design System

Obsidian & Crimson premium identity. Tokens (verify in
`forge-app/lib/visual/tokens/forge_visual_tokens.dart`): background `#0B0B0D`,
surface `#141416`, elevated `#1C1C20`, primary action `#E53945`, primary text
`#F5F5F7`, secondary `#A4A4AE`. Consistent typography, hierarchy, spacing,
imagery, icons, contrast, touch targets, safe areas, keyboard behavior,
responsive layouts, haptics, reduced motion, VoiceOver labels. Every screen
handles loading, data, empty, partial, slow, offline, error, permission denial,
retry, success. No nested-card clutter, random gradients, clipped text, dead
space, duplicate primary actions, or developer jargon.

---

## 9. Security & Privacy

Verify authentication, OTP (hash, purpose binding, attempt lockout, expiry,
single-use, rate limit, session revocation), PKCE S256, role/org/branch
authorization, assigned-client relationships, media/resource ownership,
nutrition/progress-photo sharing, trainer-private notes, account deletion,
secure local storage, logging hygiene. Negative tests: cross-client, unrelated
trainer, cross-organization, ID substitution, revoked sharing, private notes,
financial access. Backend enforces authorization; frontend visibility is never
authorization. No permanent unrestricted private media links.

---

## 10. Financial Integrity

PT credits, appointments, payments, receipts, membership, commission, payroll,
inventory and ledgers require authorization, transactionality, idempotency,
explicit state transitions, audit history and recovery. Duplicate requests must
not duplicate financial effects. Preserve existing Owner behavior; no new Owner
scope during Client/Trainer work.

---

## 11. AI Governance

AI may draft programs, explain exercises, parse meals, assist recognition,
summarize training and answer education questions. Deterministic code for
calculations, timers, aggregation, units, schedules, progression rules,
filtering and validation. Minimal context to providers; validate structured
output; manual paths always available. Never fabricate form accuracy, activation,
rep counts, intake, body fat, diagnosis, approval, consent or results.

---

## 12. Testing, Verification & Release

Levels: (1) targeted dev checks, (2) feature acceptance incl. persistence and
authorization, (3) milestone journeys on the iPhone simulator, (4) release
candidate broad verification against one coherent checkpoint.

Record evidence tied to the checkpoint. Do not run the full suite after every
edit; do not repeatedly rerun a failing command without a changed hypothesis;
never mask failures with forceExit or inflated timeouts. Track independently:
Flutter analyze, Flutter tests, backend unit, backend E2E, iOS simulator build,
iOS simulator runtime, physical iPhone, native camera/mic, signed iOS archive,
Android APK, Android AAB, physical Android, store readiness/approval.
A simulator debug build is not a release; a compiled APK is not runtime
verification. Preserve signing keys and package identifiers; publish nothing
externally without explicit user authorization.

---

## 13. Resume Protocol

1. Read `AGENTS.md` (rules) and `FORGE_V4_EXECUTION_STATE.md` (ledger).
2. `git status`, `git log -8 --oneline`, `df -h /System/Volumes/Data`.
3. Pick the next incomplete Client/Trainer item from the ledger; implement a
   complete vertical slice (backend contract → client UI → persistence →
   targeted verification).
4. Update the ledger at meaningful checkpoints only.
