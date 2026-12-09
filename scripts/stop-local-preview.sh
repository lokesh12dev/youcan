#!/usr/bin/env bash
# Stops only the services started by scripts/start-local-preview.sh.
# PostgreSQL is a shared dependency and is intentionally left running.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
STATE_DIR="$ROOT/.local-preview"
PID_DIR="$STATE_DIR/pids"

BACKEND_PORT="${YOUCAN_BACKEND_PORT:-3030}"
OWNER_WEB_PORT="${YOUCAN_OWNER_WEB_PORT:-3000}"
FLUTTER_WEB_PORT="${YOUCAN_FLUTTER_WEB_PORT:-8080}"

port_listener() { lsof -nP -iTCP:"$1" -sTCP:LISTEN -t 2>/dev/null | head -1; }

kill_tree() { # pid
  local pid="$1"
  [ -n "$pid" ] || return 0
  kill -0 "$pid" 2>/dev/null || return 0
  local child
  for child in $(pgrep -P "$pid" 2>/dev/null); do kill_tree "$child"; done
  kill "$pid" 2>/dev/null || true
}

stop_one() { # name, port
  local name="$1" port="$2" pid
  pid="$(cat "$PID_DIR/$name.pid" 2>/dev/null || true)"
  if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
    echo "Stopping $name (pid $pid)..."
    kill_tree "$pid"
  else
    echo "$name is not running (no live pid)."
  fi
  rm -f "$PID_DIR/$name.pid"
}

stop_one flutter-web "$FLUTTER_WEB_PORT"
stop_one owner-web "$OWNER_WEB_PORT"
stop_one backend "$BACKEND_PORT"

sleep 3
for pair in "flutter-web:$FLUTTER_WEB_PORT" "owner-web:$OWNER_WEB_PORT" "backend:$BACKEND_PORT"; do
  name="${pair%%:*}"; port="${pair##*:}"
  listener="$(port_listener "$port")"
  if [ -n "$listener" ]; then
    echo "WARNING: port $port is still held by PID $listener (not killed because ownership is unclear)."
  fi
done

echo "Preview stopped. PostgreSQL was left running for other local work."
