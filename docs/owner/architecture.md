# FORGE FITNESS Owner OS — Final Architecture Recommendation (Corrected)

---

## 1. Selected Architecture — Option C (Approved Gates 1–5)

- **Backend Core (`forge-backend/`):** Existing NestJS modular monolith upgraded from SQLite -> **PostgreSQL 16 (Docker Compose)** (`forge_dev` + isolated `forge_test`), keeping member Stage 1–8 pilot endpoints untouched and adding strictly isolated `/api/v1/owner/*` modules behind `@Phase2Only()`, `@OwnerFeature()`, and PostgreSQL-backed `OwnerRbacGuard`.
- **Dual Client Architecture (Gate 2):**
  - **Mobile Pocket Owner (`forge-app/` Flutter):** Adds a dedicated feature-flagged Owner Workspace (`Overview`, `Finance`, `CRM`, `Operations`, `More`) while preserving all 5 member tabs (`Home`, `Exercises`, `Learn`, `Inbox`, `Settings`) and encrypted `OfflineVault` persistence untouched.
  - **Desktop Owner Console (`forge-owner-web/` Next.js + TypeScript):** Responsive web admin sharing single JWT authentication, exact `ForgeColors` light/dark design tokens, organizations, branches, RBAC permissions, and API contracts with `forge-backend`.
- **OpenWA Integration Boundary (Gate 3):** Isolated sidecar concept referencing local `OpenWA copy/` (`v0.34.0`, MIT License) with `whatsapp-web.js` as initial dev engine and Baileys configurable behind `MessagingGatewayPort`. Phase 1 implements **configuration schema, provider abstraction, capability checks, and `MockMessagingProvider` ONLY** (zero live WhatsApp campaigns).
- **Payments & Instagram (Gate 5):** Phase 3 builds `upi://pay` QR + Cash/Bank/Manual verification + Razorpay webhook adapter (QR generation never equates to paid!). Phase 6 builds official Meta Graph API Instagram adapter + sandbox simulator.

---

## 2. Phase 1 Resource Discipline & Module Boundaries

Per Phase 1 scope boundaries:
- **Running Docker Infrastructure Now:** PostgreSQL 16 container (`postgres:16-alpine`) with persistent named volume, healthcheck, `forge_dev` + `forge_test` init script. Redis/BullMQ and live OpenWA Chromium containers sit under clean optional Docker Compose `profiles` (`--profile messaging` / Phase 2+) so Phase 1 consumes minimal RAM without premature microservices.
- **Planned Domain Module Folders Prepared Cleanly (`src/owner/`):** `organizations`, `branches`, `rbac`, `audit`, `dashboard`, `settings`, `messaging` (Phase 1 mock/contract), plus documented placeholder boundary contracts (without fake `200 OK` dummy APIs!) for Phase 2–7 modules (`accounting`, `memberships`, `crm`, `inventory`, `hrms`, `reporting`).

---

## 3. Member Privacy & Multi-Branch Security Firewall

- Owner endpoints never query or join private member fitness tables (`WorkoutSession`, `WorkoutPlan`, `FoodLog`, `FormSession`, `ExerciseFeedback`, private `/space` trainer `SpaceMessage`).
- Branch and Organization authorization is verified strictly server-side from verified JWT `userId` (`tokenVersion` checked) against `OrgMembership` & `OrgMembershipBranchScope` in PostgreSQL.
