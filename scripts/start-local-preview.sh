#!/usr/bin/env bash
# YOUCAN local preview launcher.
# Starts the authoritative backend, the Owner web console and the Flutter web
# preview against an isolated local QA database. Idempotent: never starts a
# duplicate service and never terminates processes it does not own.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

STATE_DIR="$ROOT/.local-preview"
LOG_DIR="$STATE_DIR/logs"
PID_DIR="$STATE_DIR/pids"
mkdir -p "$LOG_DIR" "$PID_DIR"

BACKEND_PORT="${YOUCAN_BACKEND_PORT:-3030}"
OWNER_WEB_PORT="${YOUCAN_OWNER_WEB_PORT:-3000}"
FLUTTER_WEB_PORT="${YOUCAN_FLUTTER_WEB_PORT:-8080}"
PG_PORT="${YOUCAN_PG_PORT:-5432}"
PG_USER="${YOUCAN_PG_USER:-forge}"
PG_PASSWORD="${YOUCAN_PG_PASSWORD:-forge_dev_local_change_me}"
PG_DB="${YOUCAN_PREVIEW_DB:-forge_preview}"
DATABASE_URL="postgresql://${PG_USER}:${PG_PASSWORD}@127.0.0.1:${PG_PORT}/${PG_DB}?schema=public"
CORS_ORIGIN="http://localhost:${OWNER_WEB_PORT},http://127.0.0.1:${OWNER_WEB_PORT},http://localhost:${FLUTTER_WEB_PORT},http://127.0.0.1:${FLUTTER_WEB_PORT}"
PSQL="$(command -v psql || true)"
PG_ISREADY="$(command -v pg_isready || true)"
BREW_PG_PREFIX="${HOMEBREW_PREFIX:-/opt/homebrew}/opt/postgresql@16"

info() { printf '  %s\n' "$*"; }
fail() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

port_listener() { lsof -nP -iTCP:"$1" -sTCP:LISTEN -t 2>/dev/null | head -1; }
pid_alive() { [ -n "${1:-}" ] && kill -0 "$1" 2>/dev/null; }
read_pid() { cat "$PID_DIR/$1.pid" 2>/dev/null || true; }

http_ok() { curl -s -o /dev/null -w '%{http_code}' --max-time 3 "$1" 2>/dev/null | grep -q '^2\|^3'; }

wait_http() { # url, seconds, label
  local url="$1" limit="$2" label="$3" i=0
  while [ "$i" -lt "$limit" ]; do
    if http_ok "$url"; then return 0; fi
    sleep 2; i=$((i + 2))
  done
  return 1
}

echo
echo "YOUCAN local preview"
echo "===================="

# --- dependencies -----------------------------------------------------------
command -v node >/dev/null || fail "node is required"
command -v npm >/dev/null || fail "npm is required"
command -v flutter >/dev/null || fail "flutter is required"
[ -d forge-backend/node_modules ] || fail "forge-backend/node_modules missing (run: cd forge-backend && npm install)"
[ -d forge-owner-web/node_modules ] || fail "forge-owner-web/node_modules missing (run: cd forge-owner-web && npm install)"

AVAIL_KB=$(df -k "$ROOT" | awk 'NR==2 {print $4}')
AVAIL_GB=$((AVAIL_KB / 1024 / 1024))
info "Disk available: ${AVAIL_GB} GiB"
if [ "$AVAIL_GB" -lt 5 ]; then fail "Less than 5 GiB free; refusing to start builds. Free disk space first."; fi
if [ "$AVAIL_GB" -lt 10 ]; then info "WARNING: low disk (<10 GiB). Flutter web compilation may fail."; fi

# --- PostgreSQL -------------------------------------------------------------
if [ -z "$PG_ISREADY" ] && [ -x "$BREW_PG_PREFIX/bin/pg_isready" ]; then PG_ISREADY="$BREW_PG_PREFIX/bin/pg_isready"; fi
if [ -z "$PSQL" ] && [ -x "$BREW_PG_PREFIX/bin/psql" ]; then PSQL="$BREW_PG_PREFIX/bin/psql"; fi

if [ -n "$PG_ISREADY" ] && "$PG_ISREADY" -h 127.0.0.1 -p "$PG_PORT" -q 2>/dev/null; then
  info "PostgreSQL already running on 127.0.0.1:${PG_PORT}"
else
  info "Starting PostgreSQL (postgresql@16)..."
  if command -v brew >/dev/null; then
    brew services start postgresql@16 >>"$LOG_DIR/postgres.log" 2>&1 || true
  fi
  for _ in $(seq 1 15); do
    [ -n "$PG_ISREADY" ] && "$PG_ISREADY" -h 127.0.0.1 -p "$PG_PORT" -q 2>/dev/null && break
    sleep 1
  done
  if [ -n "$PG_ISREADY" ] && ! "$PG_ISREADY" -h 127.0.0.1 -p "$PG_PORT" -q 2>/dev/null; then
    fail "PostgreSQL did not start on port ${PG_PORT}. See .local-preview/logs/postgres.log"
  fi
fi

if [ -n "$PSQL" ]; then
  if ! PGPASSWORD="$PG_PASSWORD" "$PSQL" -h 127.0.0.1 -p "$PG_PORT" -U "$PG_USER" -d "$PG_DB" -tAc 'select 1' >/dev/null 2>&1; then
    info "Creating preview database ${PG_DB}..."
    PGPASSWORD="$PG_PASSWORD" "$PSQL" -h 127.0.0.1 -p "$PG_PORT" -U "$PG_USER" -d postgres -c "CREATE DATABASE \"${PG_DB}\" OWNER \"${PG_USER}\"" >>"$LOG_DIR/postgres.log" 2>&1 \
      || fail "Could not create database ${PG_DB}. See .local-preview/logs/postgres.log"
  fi
  USER_COUNT=$(PGPASSWORD="$PG_PASSWORD" "$PSQL" -h 127.0.0.1 -p "$PG_PORT" -U "$PG_USER" -d "$PG_DB" -tAc 'select count(*) from "User"' 2>/dev/null || echo 0)
  if [ "${USER_COUNT:-0}" = "0" ]; then
    info "Preview database is empty; applying migrations and base seed (this can take a few minutes)..."
    ( cd forge-backend && DATABASE_URL="$DATABASE_URL" npx prisma migrate deploy && DATABASE_URL="$DATABASE_URL" npm run seed ) >>"$LOG_DIR/seed.log" 2>&1 \
      || fail "Database migration/seed failed. See .local-preview/logs/seed.log"
  else
    info "Applying pending migrations..."
    ( cd forge-backend && DATABASE_URL="$DATABASE_URL" npx prisma migrate deploy ) >>"$LOG_DIR/seed.log" 2>&1 \
      || fail "Pending migration failed. See .local-preview/logs/seed.log"
  fi
  info "Ensuring QA accounts..."
  DATABASE_URL="$DATABASE_URL" node scripts/seed-preview-qa.mjs >>"$LOG_DIR/seed.log" 2>&1 \
    || fail "QA account seeding failed. See .local-preview/logs/seed.log"
else
  info "WARNING: psql not found; assuming the preview database is already prepared."
fi

# --- backend ----------------------------------------------------------------
BACKEND_PID=$(read_pid backend)
if pid_alive "$BACKEND_PID" && http_ok "http://127.0.0.1:${BACKEND_PORT}/api/v1/health"; then
  info "Backend already running (pid ${BACKEND_PID}) on :${BACKEND_PORT}"
else
  LISTENER=$(port_listener "$BACKEND_PORT")
  if [ -n "$LISTENER" ]; then
    info "Port ${BACKEND_PORT} is already in use by PID ${LISTENER}; leaving it untouched."
  else
    info "Starting backend on :${BACKEND_PORT}..."
    ( cd forge-backend && exec env \
      DATABASE_URL="$DATABASE_URL" PORT="$BACKEND_PORT" \
      ENABLE_OWNER_CONSOLE="${YOUCAN_ENABLE_OWNER_CONSOLE:-true}" \
      ENABLE_PHASE2_WORKSPACES="${YOUCAN_ENABLE_PHASE2_WORKSPACES:-true}" \
      CORS_ORIGIN="$CORS_ORIGIN" \
      nohup npm run start ) >"$LOG_DIR/backend.log" 2>&1 &
    echo $! >"$PID_DIR/backend.pid"
    BACKEND_PID=$(read_pid backend)
    wait_http "http://127.0.0.1:${BACKEND_PORT}/api/v1/health" 90 "backend" \
      || fail "Backend did not become healthy. See .local-preview/logs/backend.log"
    info "Backend healthy (pid ${BACKEND_PID})"
  fi
fi

# --- Owner web --------------------------------------------------------------
OWNER_PID=$(read_pid owner-web)
if pid_alive "$OWNER_PID" && http_ok "http://127.0.0.1:${OWNER_WEB_PORT}/"; then
  info "Owner web already running (pid ${OWNER_PID}) on :${OWNER_WEB_PORT}"
else
  LISTENER=$(port_listener "$OWNER_WEB_PORT")
  if [ -n "$LISTENER" ]; then
    info "Port ${OWNER_WEB_PORT} is already in use by PID ${LISTENER}; leaving it untouched."
  else
    info "Starting Owner web on :${OWNER_WEB_PORT}..."
    ( cd forge-owner-web && exec nohup npm run dev ) >"$LOG_DIR/owner-web.log" 2>&1 &
    echo $! >"$PID_DIR/owner-web.pid"
    OWNER_PID=$(read_pid owner-web)
    wait_http "http://127.0.0.1:${OWNER_WEB_PORT}/" 90 "owner web" \
      || fail "Owner web did not start. See .local-preview/logs/owner-web.log"
    info "Owner web ready (pid ${OWNER_PID})"
  fi
fi

# --- Flutter web ------------------------------------------------------------
FLUTTER_PID=$(read_pid flutter-web)
if pid_alive "$FLUTTER_PID" && http_ok "http://127.0.0.1:${FLUTTER_WEB_PORT}/"; then
  info "Flutter web already running (pid ${FLUTTER_PID}) on :${FLUTTER_WEB_PORT}"
else
  LISTENER=$(port_listener "$FLUTTER_WEB_PORT")
  if [ -n "$LISTENER" ]; then
    info "Port ${FLUTTER_WEB_PORT} is already in use by PID ${LISTENER}; leaving it untouched."
  else
    info "Starting Flutter web preview on :${FLUTTER_WEB_PORT} (first compile can take a while)..."
    ( cd forge-app && exec nohup flutter run -d web-server --web-hostname=127.0.0.1 --web-port="$FLUTTER_WEB_PORT" ) >"$LOG_DIR/flutter-web.log" 2>&1 &
    echo $! >"$PID_DIR/flutter-web.pid"
    FLUTTER_PID=$(read_pid flutter-web)
    wait_http "http://127.0.0.1:${FLUTTER_WEB_PORT}/" 240 "flutter web" \
      || fail "Flutter web did not start. See .local-preview/logs/flutter-web.log"
    info "Flutter web ready (pid ${FLUTTER_PID})"
  fi
fi

echo
echo "Preview URLs"
echo "------------"
echo "  Client / Trainer app (Flutter web): http://127.0.0.1:${FLUTTER_WEB_PORT}"
echo "  Owner console:                     http://127.0.0.1:${OWNER_WEB_PORT}"
echo "  Backend health:                    http://127.0.0.1:${BACKEND_PORT}/api/v1/health"
echo
echo "QA accounts: see docs/LOCAL_PREVIEW.md (password in scripts/.env.qa.local)."
echo "Status: scripts/local-preview-status.sh    Stop: scripts/stop-local-preview.sh"
echo
