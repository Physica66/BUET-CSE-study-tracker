#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
PID_FILE=".study-tracker.pid"

if [[ -f "$PID_FILE" ]]; then
  PID="$(cat "$PID_FILE")"
  if kill -0 "$PID" 2>/dev/null; then
    kill "$PID"
    echo "Stopped BUET CSE Study Tracker (PID $PID)."
  else
    echo "Process $PID was not running."
  fi
  rm -f "$PID_FILE"
else
  # Fallback: stop any next-server listening on port 3000 in this workspace
  PIDS="$(lsof -ti tcp:3000 2>/dev/null || true)"
  if [[ -n "$PIDS" ]]; then
    kill $PIDS
    echo "Stopped server on port 3000 (PIDs: $PIDS)."
  else
    echo "No running Study Tracker server found."
  fi
fi
