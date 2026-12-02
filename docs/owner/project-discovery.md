# FORGE FITNESS Owner OS — Project Discovery, Legacy Audit & Reuse Matrix (Corrected)

> **Missing Root Docs Note (Correction 2.4):** `agent.md` and `experimental.md` do **not** exist in `/Users/m.lokesh/Desktop/youcan/`. No synthetic history or replacement files are invented; governance rests strictly on [AGENTS.md](file:///Users/m.lokesh/Desktop/youcan/AGENTS.md), [MASTER_BLUEPRINT.md](file:///Users/m.lokesh/Desktop/youcan/MASTER_BLUEPRINT.md), [app.md](file:///Users/m.lokesh/Desktop/youcan/app.md), [cloud.md](file:///Users/m.lokesh/Desktop/youcan/cloud.md), [IMPLEMENTATION_STATUS.md](file:///Users/m.lokesh/Desktop/youcan/IMPLEMENTATION_STATUS.md), and the `docs/owner/` specifications.

---

## 1. Legacy Owner & Coaching Component Dependency & Usage Audit (Correction 2.5)

Observed via clean workspace reference search (excluding caches/`node_modules`/`.dart_tool`):

| Component & Path | Callers / Dependencies Observed | Behavior & Risks Observed | Official Classification(s) |
| :--- | :--- | :--- | :--- |
| **`forge-app/lib/screens/owner/owner_dashboard_view.dart`** (`OwnerDashboardView`) | Zero imports in `forge-app/lib` or `forge-app/test`. Uses raw `package:http/http.dart`, imports `AppConfig` & `ForgeTheme`. | Uses raw HTTP without `Authorization: Bearer`, initializes hardcoded fallback revenue (`245000`), occupancy (`34`), fees (`1850`), `catch (_) {}` swallows failures, non-functional OpenWA SnackBar. | **`Unmounted`**, **`Legacy`**, **`Unsafe`**, **`Scheduled for replacement`** (Replaced by Phase 1 Pocket Owner Workspace behind feature flag) |
| **`forge-app/lib/services/space_service.dart`** (`SpaceService`, `SpaceMessageStore`) | Zero imports in `forge-app/lib` or `forge-app/test`. Uses raw `http` + unauthenticated `/space` `socket_io_client`. | Contains mock chat array (`Coach Arun`, `OpenNutriTracker`), sends raw socket payloads without `ApiClient` Bearer lifecycle. | **`Unmounted`**, **`Legacy`**, **`Unsafe`**, **`Scheduled for replacement`** (Preserve untouched during Phase 1 or archive cleanly; `/space` coaching stays isolated) |
| **`forge-backend/src/owner/owner.controller.ts`** (`OwnerController`, `OwnerModule`) | Mounted in `AppModule`; guarded by `@Phase2Only()` + `@Roles('OWNER')`; reads/writes `Gym`, `CrmLead`, `EquipmentItem`, `ErpTransaction`. | Flat single-gym checks (`gym.ownerId`), no org/branch/RBAC permissions, `erpSummary` naively sums mixed revenue & payouts without double-entry; `crm/remind` throws `400`. | **`Active` (Feature-Flagged `@Phase2Only()`), `Legacy`**, **`Scheduled for replacement`** (Keep legacy route contract untouched behind flags OR cleanly scope/deprecate as new v1 `/owner/*` modules replace it step-by-step in Phases 1–4!) |
| **`forge-backend/prisma/schema.prisma`: `ErpTransaction`, `CrmLead`, `EquipmentItem`** | Seeded in `prisma/seed.ts` (`3 leads`, `3 equipment`, `4 txns` in `dev.db`); referenced only by `OwnerController` and `seed.ts`. | `ErpTransaction` uses unindexed single integer rupees without debit/credit accounts, tax split, or fiscal locks; `CrmLead` lacks org/branch/pipeline audit. | **`Legacy`**, **`Scheduled for replacement`** (Migrated intact to PostgreSQL in Phase 1; superseded cleanly in Phases 2–5 without data loss) |
| **`forge-backend/src/space/space.controller.ts` & `space.gateway.ts`** | Mounted in `AppModule`; guarded by `@Phase2Only()` + JWT `tokenVersion` verification on REST and WS `/space`. | Implements isolated 1:1 `SpaceMessage` between member & trainer (`senderId`/`receiverId`). | **`Active` (`@Phase2Only()`), `Reusable` (Private Member↔Trainer Coaching ONLY — keep strictly isolated from `/owner/inbox`)** |
| **`forge-backend/src/gyms/gyms.controller.ts`** (`GymsModule`) & `FindGymScreen` | Used actively by `FindGymScreen` (`SpaceTab` & E2E tests); serves 1,713 seeded Chennai gyms. | Public authenticated gym catalog; must add `mode: 'insensitive'` for PostgreSQL `contains` queries. | **`Active`**, **`Reusable`** |
| **`forge-app/lib/theme/forge_theme.dart` (`ForgeColors`)** | Active across entire member Flutter app. Exact verified values: `#F7F7F5`, `#FFFFFF`, `#EEEEEC`, `#D4F95A`, `#ECF9B8`, `#161616`, `#6E6E6A`, `#E6E6E2`, `#2E8B57`, `#D97706`, `#DC2626`. | Matches approved Home PNG (`Pasted 02-12-2026 at 13.01.27 copy.png`). | **`Active`**, **`Reusable`** (Canonical tokens for both Flutter & Next.js Owner Console) |
| **Individual Member Core (`WorkoutsModule`, `FormModule`, `ExercisesModule`, `LearnModule`, `AuthModule`, `OfflineVault`, `MainShell`)** | Active pilot tabs & APIs; verified in Stage 1 & 2 E2E + Flutter tests (`8/8` backend E2E, `18/18` Flutter). | Must remain completely operational and firewalled from Owner CRM/Accounting APIs. | **`Active`**, **`Reusable`** |

---

## 2. Database Row Baseline Prior to PostgreSQL Migration

Verified directly on `/Users/m.lokesh/Desktop/youcan/forge-backend/prisma/dev.db`:
`User: 3`, `Gym: 1,713`, `Exercise: 467`, `WorkoutProgram: 3`, `Article: 3`, `DietPlan: 3`, `Recipe: 5`, `WorkoutPlan: 0`, `WorkoutSession: 0`, `FoodLog: 0`, `GymMembership: 1`, `CrmLead: 3`, `EquipmentItem: 3`, `ErpTransaction: 4`, `SpaceMessage: 6`.
