#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

PID_FILE=".study-tracker.pid"
PORT="${PORT:-3000}"

if [[ -f "$PID_FILE" ]] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  echo "BUET CSE Study Tracker is already running (PID $(cat "$PID_FILE")) on port $PORT."
  exit 0
fi

if [[ ! -d ".next" ]]; then
  echo "Building production bundle first..."
  npm run build
fi

nohup npx next start -H 0.0.0.0 -p "$PORT" > .study-tracker.log 2>&1 &
SERVER_PID=$!
echo "$SERVER_PID" > "$PID_FILE"

LAN_IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || echo 'your-mac-ip')"
HOST_LOCAL="$(scutil --get LocalHostName 2>/dev/null || hostname -s)"

echo "BUET CSE 1-2 Study Tracker started (PID $SERVER_PID)"
echo "  Mac:         http://localhost:$PORT"
echo "  iPad/Phone:  http://$LAN_IP:$PORT"
echo "  Bonjour LAN: http://$HOST_LOCAL.local:$PORT"
echo "  Logs:        $(pwd)/.study-tracker.log"
