#!/usr/bin/env bash
# Stops what the run started, by recorded PID and container ID only; evidence stays.
# Usage: bash stop.sh (EVIDENCE_DIR set in the environment)
set -uo pipefail
: "${EVIDENCE_DIR:?EVIDENCE_DIR is not set; fanin sets it, a manual run exports it first}"
[ -f "$EVIDENCE_DIR/cid.txt" ] && docker stop "$(<"$EVIDENCE_DIR/cid.txt")" >/dev/null 2>&1
if [ -f "$EVIDENCE_DIR/pids.txt" ]; then
  while read -r pid; do [ -n "$pid" ] && kill -TERM -- "-$pid" 2>/dev/null; done <"$EVIDENCE_DIR/pids.txt"
fi
[ -d "$EVIDENCE_DIR" ] && echo "evidence kept in $EVIDENCE_DIR"
exit 0
