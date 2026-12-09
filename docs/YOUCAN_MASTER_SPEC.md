# YOUCAN MASTER SPECIFICATION

**Status:** authoritative consolidated specification (V9.0)
**Product:** YOUCAN (formerly FORGE FITNESS)
**Canonical repository:** `/Users/m.lokesh/Desktop/youcan`
**Active development branch:** `gemini/v9-master-construction`

This document consolidates the available product requirements into one source
of truth. It does not replace the detailed supporting documents; it defines
the product, the scope and the acceptance rules, and points to the detail.

## Source documents

- `MASTER_BLUEPRINT.md` — full Client / Trainer / Owner product blueprint.
- `YOUCAN_V5_MASTER_SPEC.md` — consolidated V5.0 product + V5.1 execution spec.
- `app.md` / `cloud.md` — mobile and backend architecture notes.
- `docs/owner/` — Owner console domain specifications.
- `docs/integrations/` — provider integration notes.
- `docs/verification/` — verification evidence.
- V9.0 construction directive (Gemini takeover, 2026-12-09).

**Unavailable sources (recorded honestly):** separate V6, V7 and V8
specification documents are not present in this repository. Their requirements
must be reconstructed from the ledgers, commit history and this document.
Do not claim to have recovered documents that are not available.

---

## 1. Product identity

YOUCAN is one connected fitness ecosystem with three product experiences on
one authoritative backend:

- **YOUCAN Client** — personal fitness, workout logging, exercise education,
  nutrition, wellness, progress, coaching and gym membership.
- **YOUCAN Trainer** — professional coaching, client management, programming,
  coached sessions, nutrition, check-ins, appointments and technique review.
- **YOUCAN Owner** — gym business operating system: CRM, ERP, accounting,
  operations, finance, employees, communication and intelligence.

A Client must be able to train independently without a gym or trainer. A
Trainer sees only authorized clients. An Owner sees only authorized business
records. Private health records and private coaching conversations are never
exposed to unrelated staff.

Public brand is YOUCAN. Internal `forge*` identifiers are preserved for
signing, package and migration compatibility.

## 2. Architecture

```text
youcan/
├── forge-app/        Flutter: Client, Trainer, Pocket Owner
├── forge-backend/    NestJS + Prisma + PostgreSQL
├── forge-owner-web/  Next.js Owner Business Console
├── app/              Historical Kotlin Android reference only
└── docs/             Product and engineering knowledge
```

One canonical Flutter application. Native Swift for iOS capabilities, Kotlin
for Android capabilities. Preserve the backend, database and Owner web
architecture. No competing applications, databases or automation schedulers.

## 3. Roles and authorization

Roles: OWNER, BRANCH_MANAGER, ACCOUNTANT, SALES_RECEPTION, TRAINER,
INVENTORY_MANAGER, HR_MANAGER, AUDITOR, MEMBER.

Backend-authorized identity determines the workspace: CLIENT → Client Home;
TRAINER → Trainer Today; OWNER → Owner console / Pocket Owner; STAFF →
permitted business workspace. Frontend role selection never grants
permissions. Enforce organization, legal-entity, branch, trainer-client
assignment and sharing-consent isolation server-side.

## 4. Authentication, onboarding and session lifecycle

- Launch: native splash, secure initialization, session restore, startup
  recovery, first-time routing.
- Sign-in: email/password, validation, visibility toggle, remember-me,
  loading, error recovery.
- Registration: account details, email verification, consent, duplicate
  handling, verification recovery.
- Recovery: OTP request, expiry, attempt limits, resend restrictions,
  single-use verification, password reset, session invalidation. Reconcile the
  historical OTP-lockout defect (expected 401, observed 201) against current
  behavior.
- Social auth (Google/Apple) only when genuinely configured; no fake buttons.
- Session lifecycle: token refresh, secure storage, account switching,
  logout, expiry, deletion, data export where required.
- Secure web handoff with single-use authorization codes and S256 PKCE.

Client onboarding: goals, experience, equipment, schedule, activity, units,
nutrition preferences, optional measurements, limitations.
Trainer onboarding: professional profile, specialties, availability, gym
association, authorized client relationships.
Owner onboarding: organization, legal entity, branch, settings, currency,
timezone, tax configuration, staff, membership products, accounting setup.

## 5. Client portal

Navigation: **HOME | TRAIN | LEARN | INBOX | PROFILE**.

**Home** — greeting, real date, seven-day navigation, scheduled/completed
workout, sets, duration, calories, hydration, weekly summaries, progress,
appointments, coaching messages, membership, next action. No invented metrics.

**Train** — today's workout, active workout, quick start, custom workouts,
saved routines, workout programs, exercise library, Muscle Explorer,
favorites, history, personal records, warm-up, mobility, recovery, Form Coach.
All destinations connect to real training functionality.

**Workout engine** — entry from empty/routine/program/scheduled/previous/
interrupted session; add/remove/replace/reorder/skip exercise; add/edit/
duplicate/delete/complete sets; weight, reps, duration, distance, RPE, RIR;
warm-up, working, drop sets; supersets and circuits; previous performance,
PRs, history suggestions, trainer prescriptions; configurable rest timer with
presets, pause/resume/skip, next-exercise cue and timestamp restoration;
session start/pause/resume/restore/save/finish/discard with confirmation;
draft persistence across restart and offline; completion summary with actual
duration, volume, records, effort and notes. Prevent duplicate completion.
Results feed Home, Progress, history and authorized Trainer records.

**Workout programs** — multi-week programs with training/rest days, exercise
prescriptions, duration, goals, difficulty, progression, recovery weeks,
scheduling, current week/day, completed sessions, adherence and history.
Canonical Workout Engine integration. Exact selected exercises are preserved;
completed history never changes when future programming is edited.

**Workout builder** — multi-select exercises, search, muscle/equipment filters,
favorites, sets/reps/rest, history-derived suggestions, drag-to-reorder,
saved routines (create/edit/duplicate/delete), replacement/removal, supersets,
circuits, drop sets, tempo, RPE, RIR, notes, draft persistence, previous
workout repetition, Muscle Explorer and favorites quick-add. One builder only.

**Exercise library / Muscle Explorer** — search, aliases, muscle/equipment/
difficulty filters, movement patterns, favorites, details (primary/secondary
muscles, setup, execution, breathing, common mistakes, alternatives,
progressions, regressions, precautions), front/back anatomy hotspots backed by
server exercise discovery, approved demonstration media only. Flow: Muscle
Explorer → Exercise → Demonstration → Add to workout → Perform → Record.

**Signature education** — DISCOVER → WATCH → UNDERSTAND → PERFORM → REPORT
EFFORT → RECEIVE GUIDANCE → IMPROVE → TRACK. Report where effort was felt,
stability, weight manageability, technique difficulty, discomfort and need for
trainer assistance on an interactive body map. Feedback persists and links to
authorized trainer review. Subjective effort is never presented as measured
activation; soreness never guarantees growth; no injury diagnosis; concerning
symptoms get stop-and-seek-help guidance.

**Form Coach** — exercise selection, camera position/lighting instructions,
calibration, real pose landmarks with confidence handling, skeleton, rep
counting, tempo, movement cues, session summary, recording/import, trainer
sharing. Never fabricate landmarks, reps or accuracy. Not a medical device.

**Warm-up / mobility / recovery** — flow builder, timed runner, hold and rep
timers, transitions, form cues, pause/resume, categories, reviewed flows,
custom/saved sequences, workout integration, real demonstration media where
approved.

**Nutrition** — daily dashboard, calories/protein/carbs/fat/fiber, hydration,
meals, date navigation, add/edit/delete/duplicate/move food, copy meal or day,
repeat yesterday, saved meals, custom foods and recipes, favorites, recent and
frequent foods, analytics, coach targets and notes, target history. India-first
catalogue with Tamil and English aliases, raw vs cooked distinction, serving
quantities, source attribution and historical snapshot preservation. Barcode,
label photo, meal photo and natural-language capture with review and
correction; unreadable nutrients remain unknown. Mandatory two known defects
to reconcile: repeat-yesterday and save-real-meal-preset.

**Recipes / diet plans / grocery / cook mode** — real images and approved
videos where available, ingredients, quantities, preparation, cooking steps,
servings, per-serving and total nutrition, allergens, alternatives, save,
customize, adjust servings, add to diary, add to grocery, cook mode, watch
video. Diet plans: browse, goal filters, preview, customize, schedule, assign,
substitute, confirm consumption; planned meals never become consumed
automatically. Grocery: add recipes/plans, consolidate compatible quantities,
edit, delete, purchased state, categories, persistence, sharing. Cook mode:
steps, ingredients, timers, media, previous/next, completion. Reuse the
existing video player; placeholders are not complete multimedia.

**Learn / wellness / skincare** — Hub, Articles, Videos, Workouts, Diets,
Recipes, Tools. Articles: search, categories, bookmarks, reading progress,
references, related content. Videos: exercise, technique, warm-up, recovery,
nutrition, recipes, wellness. Tools: BMI, BMR, TDEE, macros, 1RM, plate
calculator, body-fat estimate, training volume, unit conversion with documented
formulas. Skincare/wellness: skin-type education, age-appropriate guidance,
morning/evening routines, nutrition drinks, healthy food, homemade face-mask
education, product education, saved routines and Q&A. No unsupported medical or
cosmetic claims; no invented exact quantities from unclear footage.

**Inbox (YOUCAN Connect)** — conversation list, search, unread counts,
participant identity, messages, pinned composer, keyboard-safe layout,
replies, reactions, images, videos, voice notes, PDFs, exercise/workout/meal/
recipe/food-summary/check-in/appointment/form-review cards. Real delivery,
persistence, retry, pagination, reconnection and dedupe. Private media is never
exposed through unrestricted links; delivery confirmation is never fabricated.

**Profile / gym discovery / membership** — personal details, goals,
preferences, photo, units, appearance, notifications, language, privacy, data
sharing, account lifecycle. Gym discovery uses real data only (no invented
pricing or occupancy). Member portal: digital card, authorized QR, status,
validity, renewal, freeze, upgrade, cancellation request, attendance, assigned
trainer, PT packages and credits, appointments, invoices, receipts from
authoritative records.

**Progress** — weight, measurements, history, editing, deletion, explicit null
clearing, unit conversion, weight synchronization, progress photos, personal
records, strength trends, per-exercise analytics, consistency, nutrition
trends, macro adherence, hydration, goal history from persisted records.
Missing data is not zero.

## 6. Trainer portal

Navigation: **TODAY | CLIENTS | PROGRAMS | INBOX | MORE**.

**Today** — assigned clients, upcoming appointments, today's sessions, pending
check-ins, unread messages, attention list, program expiry, recent activity,
nutrition review, form review, PT workload.
**Roster** — search, filters, active clients, assignment, program, last
workout, next appointment, check-in status, adherence.
**Client 360** — overview, training, workout history, nutrition, progress,
check-ins, appointments, form review, private notes from authorized records.
Private notes persist and are never exposed to client APIs.
**Program Studio** — Program → Weeks → Training days → Exercise blocks →
Exercises → Set prescriptions. Multiple weeks, schedule, rest days, exercise
selection/order/substitution, sets, reps/ranges, weight, intensity, rest,
tempo, RPE, RIR, supersets, circuits, progression, coach instructions.
Create/edit/draft/preview/duplicate/template/assign/schedule/modify future/
archive. The client receives the exact trainer-created program. Versions
preserve completed history. AI drafts require trainer review; manual
programming works without AI.
**Trainer Workout Engine** — reuse the canonical engine: select authorized
client, open assigned workout, coached session, previous performance, actual
weights/reps/sets/RPE/RIR, adjust prescriptions, substitute, adjust rest,
technique observations, complete. Distinguish prescribed vs actual, trainer vs
client entry, private notes vs shared feedback. After completion update Client
360, Progress, appointment fulfillment and PT credits/financial effects
exactly once.
**Connected coaching** — nutrition coaching (targets, effective dates,
history, notes, authorized summaries, diary review, meal/recipe sharing,
saved meals, feedback); check-ins (configuration, recurrence, questions,
reminders, submission, history, photos, review, feedback, next actions);
appointments (availability, calendar, booking, conflicts, confirm, reschedule,
cancel, complete, no-show, PT credit validation); form video review
(recording/import, preview, consent, upload, playback, timestamped comments,
feedback, follow-up).

## 7. Owner business operating system

Preserve the existing business engine and build connected domains: CRM, ERP,
Operations, Connect and Intelligence.

**Organization** — organization → legal entities → branches → staff →
operations; currency, timezone, tax configuration, cost centers, policies,
employee assignments; role-based interfaces and backend authorization.

**Dashboard / operations** — revenue, collections, cash, bank balances,
expenses, profitability, outstanding dues, memberships, attendance, renewals,
leads, conversion, trainer utilization, pending approvals, support tickets;
date/branch/legal-entity filters, comparisons, charts, drill-downs. Collected
cash is not earned revenue.

**Membership operations** — products, pricing, registration, activation,
renewal, freeze, upgrade, transfer, cancellation, attendance, QR validation,
reception, PT packages, credit balances, fulfillment.

**CRM** — contacts, Contact 360, leads, deals, pipelines, configurable stages,
kanban, tables, search, filters, custom fields, tasks, follow-ups,
assignments, import, duplicate detection, reviewed merge, activity timeline,
conversion reports; trials; quotations with real prices, approved discounts,
tax, PDF delivery, acceptance and expiry. One customer identity; the journey
Enquiry → Lead → Follow-up → Trial → Quotation → Verified payment →
Membership → Invoice → Receipt → Client invitation → Trainer assignment.
No unofficial financial records inside CRM.

**Accounting / finance** — double-entry chart of accounts, opening balances,
fiscal periods, journals, general ledger, trial balance, P&L, balance sheet,
cash flow, cost centers, branch/legal-entity reporting, audit history. Every
posted journal balances with exact decimals; closed periods protected; posted
records never silently rewritten (adjustments/reversals); no duplicate
postings; source-event traceability. Cash/bank accounts, statement import,
transactions, deposits, withdrawals, transfers, reconciliation, receivables,
payables, debt/loans/EMI, expenses, budgets, invoices, payments, receipts,
credit notes, refunds. No simulated payment success; no invented statutory
rules.

**ERP** — suppliers and ledgers; purchasing (requisition → PO → approval →
goods receipt → purchase bill → three-way match → payments → returns);
inventory (products, SKU, categories, units, warehouses, receipts, transfers,
adjustments, counts, returns, valuation, reorder alerts); POS (products,
barcode, cart, quantities, approved discounts, tax, verified payment, receipt,
return, stock deduction, accounting); equipment/assets (register,
acquisition, capitalization, depreciation, maintenance, warranty, service
history, disposal). Prevent duplicate stock and financial effects.

**HR / payroll** — employee profiles, departments, designations, branch
allocations, roles, status, documents; shifts, schedules, attendance,
approved corrections, overtime; leave policies, requests, approvals, balances,
history; payroll structures, periods, salary, allowances, deductions,
incentives, trainer commissions, attendance inputs, preview, approval,
payslips, payment status, ledger posting. Protect employee records; no
duplicate payroll or commission effects.

**WACRM / business inbox** — three-panel desktop inbox (conversations/queues/
search/filters; messages/attachments/composer; Contact 360/leads/membership/
tasks/business actions); assignment, team queues, status, tags, priority,
internal notes, templates, attachments, real-time updates, delivery info,
contact context, escalation; authorized business actions (create lead, book
trial, quotation, register member, verified payment, invoice, receipt, assign
trainer, ticket, follow-up) that respect domain validation and accounting.
Business inbox stays separate from private Trainer–Client chat.

**Provider integrations** (WhatsApp, Instagram) — official supported APIs
preferred; unofficial OpenWA isolated and gated; secure credentials, account
mapping, webhook validation, duplicate protection, incoming messages,
attachments, delivery receipts, connection status, retry, diagnostics;
consent and opt-out respected. Never claim live provider verification from
mocks.

**Support / knowledge base / automation** — tickets (creation, assignment,
category, priority, SLA, status, notes, resolution, reopening, history);
KB (membership plans, real prices, facilities, policies, hours, FAQs, review,
publish, archive, versions); one unified Workflow Studio (triggers, conditions,
actions, delays, branches, scheduling, approval, execution history, retry,
pause, disable) with durable execution, idempotency, bounded retries and
operator controls.

**Intelligence / Pocket Owner** — reports for revenue, profit, cash flow,
expenses, debt, receivables, payables, retention, churn, attendance, trainer
utilization, conversion, campaigns, inventory, branch comparison. Every metric
has a definition, data source, date range, scope, permission and drill-down.
AI may assist with questions, drafts, summaries and Tamil/English/Tanglish
communication but never authorizes financial records or grants permissions.
Pocket Owner: Overview | Finance | CRM | Operations | More on the same backend.

## 8. Security and privacy

Authentication, OTP protection, session security, role authorization,
organization/branch/legal-entity isolation, trainer-client assignment, private
notes, nutrition sharing consent, private media, financial permissions and
employee privacy. Negative-path tests: cross-client, unrelated trainer,
cross-organization, ID substitution, revoked sharing, private notes, financial
access. Backend enforces authorization; frontend visibility is not
authorization. No permanent unrestricted private media links.

## 9. Offline reliability

Encrypted OfflineVault + SyncService outbox. Account-scoped storage, stable
mutation identities, coalesced mutations, retry/backoff, idempotent replay,
conflict handling, merge of server + pending, wipe on logout/account switch.
Outbox removal is not proof of server success; verify final server state.
Financial and permission data stay server-authoritative. Cached reads never
bypass revocation or expiry.

## 10. Design system

Crimson Obsidian: background `#0B0B0D`, surface `#141416`, elevated `#1C1C20`,
primary `#E53945`, text `#F5F5F7`, secondary `#A4A4AE` (verify against
`forge-app/lib/visual/tokens/forge_visual_tokens.dart`). Client feels like a
premium fitness app; Trainer like professional coaching software; Owner like a
mature business OS. Every screen handles loading, empty, data, partial,
offline, error, permission denial, retry and success. No dead buttons, fake
success, placeholder videos presented as complete, or invented data.

## 11. AI governance

AI may draft programs, explain exercises, parse meals, assist recognition,
summarize training and answer education questions. Deterministic code owns
calculations, timers, aggregation, units, schedules, progression, filtering
and validation. Minimal context to providers; validated structured output;
manual paths always available. Never fabricate form accuracy, activation, rep
counts, intake, body fat, diagnosis, approval, consent or results. Provider
credentials stay server-side; private photos are sent only after disclosure and
user initiation.

## 12. Development platform and resources

Xcode-first with the existing iPhone 17 simulator and hot reload. **Zero
Android emulators.** Android release builds via Gradle/CLI; compilation is not
runtime verification. One heavy build at a time. Storage tiers: >30 GiB normal;
15–30 GiB incremental; 10–15 GiB conservative; <10 GiB avoid heavy builds;
<5 GiB lightweight only. Never delete source, history, databases, approved
media, signing credentials or toolchains.

## 13. Verification and acceptance

Levels: (1) targeted development checks; (2) feature acceptance including
persistence and authorization; (3) milestone journeys on the iPhone simulator;
(4) release-candidate broad verification on one coherent checkpoint.

Track independently: Flutter analyze, Flutter tests, backend unit, backend E2E
on the isolated DB, iOS simulator build, iOS simulator runtime, physical
iPhone, native camera/mic, signed archive, Android APK, Android AAB, physical
Android, store readiness. Record actual outputs tied to the checkpoint.
Do not run full suites after every edit; do not repeat a failing command
without a changed hypothesis; never mask failures with forceExit or inflated
timeouts. A successful build is not proof of product functionality.

## 14. Connected journeys (mandatory acceptance)

1. Client registration → workout → nutrition → progress.
2. CRM lead → trial → quotation → membership → payment → ledger.
3. Owner assigns trainer → client relationship → appropriate consent.
4. Trainer program → exact client program → results → trainer review.
5. Coached session → appointment fulfillment → PT credits → financial effect.
6. Nutrition targets → meal sharing → client logging → trainer feedback.
7. Exercise education → technique video → trainer review.
8. Check-in → submission → trainer feedback.
9. Membership expiry → reminder → renewal → financial records.
10. Purchasing → goods receipt → inventory → supplier ledger → payment.
11. Staff attendance → payroll → approval → payslip → accounting.
12. Customer enquiry → business inbox → ticket → resolution.
13. Sales/expenses → bank reconciliation → financial statements.
14. Relationship revocation → unauthorized access denied.

Working screens alone are not acceptance; the cross-role behavior must work.

## 15. V9.0 execution roadmap

- **M00** Gemini takeover: preserve changes, verify checkpoint, create/push
  branch, permanent instructions, master spec, ledgers.
- **M01** Shared foundation: auth, onboarding, roles, security, shared
  services, notifications.
- **M02** Client training: programs/periodization, builder, live engine,
  history, Muscle Explorer integration.
- **M03** Exercise intelligence: education, effort feedback, multimedia, Form
  Coach, warm-up, mobility, recovery.
- **M04** Nutrition completion: real defects, custom foods/recipes, saved
  meals, video content, diet plans, grocery, hydration.
- **M05** Client portal completion: Learn, wellness, skincare, Progress,
  Inbox, Profile, membership, gym discovery.
- **M06** Trainer completion: Client 360, Program Studio, Trainer Workout
  Engine, nutrition coaching, check-ins, appointments, form review.
- **M07** Connected coaching workflows.
- **M08** Owner operations: organization, branches, permissions,
  memberships, reception, attendance, PT.
- **M09** CRM. **M10** Finance/accounting. **M11** ERP. **M12** HR/payroll.
- **M13** Communication/automation. **M14** Intelligence/Pocket Owner.
- **M15** Complete product acceptance. **M16** Commercial preparation.

Do not restart completed milestones. Do not claim completion without evidence.

## 16. Resume protocol

1. Read `AGENTS.md`, this spec, `IMPLEMENTATION_STATUS.md`,
   `FORGE_V4_EXECUTION_STATE.md`.
2. Inspect `git status`, `git log -12 --oneline`, `df -h /System/Volumes/Data`.
3. Pick the next unfinished requirement; preserve existing work.
4. Implement a vertical slice; verify; update ledgers; commit; push to
   `gemini/v9-master-construction`; verify the remote SHA; continue.
