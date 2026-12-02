# FORGE FITNESS Owner OS — Backup & Rollback Guide

## 1. Pre-Phase 1 Preserved Backups (Verified On Disk)
- Binary SQLite dev snapshot: `.backups/pre_owner_phase1_2026-12-02_dev.db.bak`
- Full SQLite SQL dump: `.backups/pre_owner_phase1_2026-12-02_dev.sql`
- Binary SQLite test snapshot: `.backups/pre_owner_phase1_2026-12-02_test.db.bak`
- Earlier Stage 1–2 recovery snapshots: `.backups/dev.db.pre_recovery.bak`, `.backups/pre_recovery_2026-12-02.tar.gz`

*(Original `forge-backend/prisma/dev.db` and `forge-backend/prisma/test.db` remain UNDELETED on disk.)*

## 2. Ongoing PostgreSQL Backup & Restore Commands (Docker Compose)
```bash
# Create compressed logical backup of forge_dev
docker compose exec -T postgres pg_dump -U forge -d forge_dev --format=custom > ".backups/forge_dev_$(date +%Y%m%d_%H%M%S).dump"

# Restore cleanly into a fresh target DB
docker compose exec -T postgres pg_restore -U forge -d forge_dev --clean --if-exists < .backups/forge_dev_YYYYMMDD_HHMMSS.dump
```

## 3. Emergency Rollback Procedure (Revert Backend to SQLite)
If PostgreSQL verification fails cleanly in dev/staging:
1. Preserve Postgres dump before stopping: `docker compose exec -T postgres pg_dump -U forge -d forge_dev > .backups/rollback_pg_snapshot.sql`.
2. Restore SQLite `schema.prisma` & `prisma/sqlite_legacy_migrations` via Git checkpoint (`git show <checkpoint>:forge-backend/prisma/...`) or `.backups/pre_owner_phase1_2026-12-02_dev.db.bak`.
3. Point `DATABASE_URL="file:./dev.db"` and run `npx prisma generate`.
4. Verify `sqlite3 forge-backend/prisma/dev.db "SELECT count(*) FROM User;"` matches pre-migration count (`3` Users, `1,713` Gyms, `467` Exercises).
