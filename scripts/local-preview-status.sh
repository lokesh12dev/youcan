#!/usr/bin/env bash
# Reports the health of the YOUCAN local preview services.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
PID_DIR="$ROOT/.local-preview/pids"

BACKEND_PORT="${YOUCAN_BACKEND_PORT:-3030}"
OWNER_WEB_PORT="${YOUCAN_OWNER_WEB_PORT:-3000}"
FLUTTER_WEB_PORT="${YOUCAN_FLUTTER_WEB_PORT:-8080}"
PG_PORT="${YOUCAN_PG_PORT:-5432}"

port_listener() { lsof -nP -iTCP:"$1" -sTCP:LISTEN -t 2>/dev/null | head -1; }
http_code() {
  local code
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "$1" 2>/dev/null)"
  echo "${code:-000}"
}

show() { # name, port, url
  local name="$1" port="$2" url="$3" pid listener code
  pid="$(cat "$PID_DIR/$name.pid" 2>/dev/null || true)"
  listener="$(port_listener "$port")"
  code="$(http_code "$url")"
  printf '%-12s port %-5s pid %-8s http %-4s %s\n' "$name" "$port" "${pid:-–}" "$code" "$url"
}

echo "YOUCAN local preview status"
echo "---------------------------"
PG_ISREADY="$(command -v pg_isready || true)"
[ -z "$PG_ISREADY" ] && [ -x "${HOMEBREW_PREFIX:-/opt/homebrew}/opt/postgresql@16/bin/pg_isready" ] && PG_ISREADY="${HOMEBREW_PREFIX:-/opt/homebrew}/opt/postgresql@16/bin/pg_isready"
if [ -n "$PG_ISREADY" ] && "$PG_ISREADY" -h 127.0.0.1 -p "$PG_PORT" -q 2>/dev/null; then
  echo "postgres     port $PG_PORT   ready"
else
  echo "postgres     port $PG_PORT   NOT RUNNING"
fi
show backend "$BACKEND_PORT" "http://127.0.0.1:${BACKEND_PORT}/api/v1/health"
show owner-web "$OWNER_WEB_PORT" "http://127.0.0.1:${OWNER_WEB_PORT}/"
show flutter-web "$FLUTTER_WEB_PORT" "http://127.0.0.1:${FLUTTER_WEB_PORT}/"
