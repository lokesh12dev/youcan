# FORGE FITNESS Owner OS — PostgreSQL 16 Migration Guide (Phase 1)

## 1. Overview & Compatibility Fixes Applied
1. **Provider Change:** Switched `forge-backend/prisma/schema.prisma` datasource `provider` from `"sqlite"` to `"postgresql"`.
2. **SQLite Legacy Migrations Preserved:** Original SQLite DDL migrations archived safely at `forge-backend/prisma/sqlite_legacy_migrations/` so original SQLite files remain documented and inspectable, while `forge-backend/prisma/migrations/` contains clean PostgreSQL-native migrations (`0001_postgres_owner_phase1`).
3. **Case-Insensitive Search Portability:** Updated `GymsController` (`gyms.controller.ts`) and `ExercisesController` (`exercises.controller.ts`) `{ contains: q }` filters to include `mode: 'insensitive'` so PostgreSQL matches SQLite ASCII case-insensitive search behavior cleanly.
4. **Precision Upgrades:** Existing member models preserve exact types (`User`, `Gym`, `Exercise`, `WorkoutPlan`, `WorkoutSession`, `FoodLog`, `FormSession`, etc.), while Owner foundation & future ledger fields use PostgreSQL `@db.BigInt` / `@db.Decimal` cleanly.
5. **E2E Test Safety Guard:** Updated E2E suites (`app.e2e-spec.ts`, `stage2-workouts.e2e-spec.ts`, `owner-phase1.e2e-spec.ts`) to assert isolation against **`forge_test`** (`DATABASE_URL` containing `forge_test`), failing fast if pointed at `forge_dev` or production DBs.

## 2. Reproducible Setup & Data Transfer Steps
```bash
# 1. Start PostgreSQL 16 (+ Redis placeholder profile if needed) with health checks
docker compose up -d postgres

# 2. Deploy migrations to both forge_dev and forge_test
cd forge-backend
npx prisma migrate deploy
DATABASE_URL="postgresql://forge:forge_dev_pass@localhost:5433/forge_test" npx prisma migrate deploy

# 3. Copy & verify existing SQLite data into PostgreSQL (non-destructive!)
npx ts-node prisma/migrate-sqlite-to-postgres.ts --sqlite ./prisma/dev.db --verify

# 4. Run full PostgreSQL seed (idempotent upsert for demo Owner/Org/Branch/RBAC)
npx ts-node prisma/seed.ts
```

## 3. Script Verification Guarantees (`migrate-sqlite-to-postgres.ts`)
- Reads SQLite `forge-backend/prisma/dev.db` read-only via Node's built-in / CLI export or `sqlite3 -json` bridge.
- Transfers every row in foreign-key dependency order (`Gym -> User -> GymMembership -> Exercise -> WorkoutProgram -> Article -> DietPlan -> Recipe -> WorkoutPlan -> WorkoutPlanExercise -> WorkoutSession -> WorkoutSessionExercise -> WorkoutSet -> FoodLog -> FormSession -> ExerciseFeedback -> SpaceMessage -> CrmLead -> EquipmentItem -> ErpTransaction`).
- Automatically compares **source SQLite count vs target PostgreSQL count** and spot-checks representative primary keys (`id`), emails, `inviteCode`, `assetId`, and timestamps before reporting success.
- **Never modifies or deletes SQLite `.db` files.**
