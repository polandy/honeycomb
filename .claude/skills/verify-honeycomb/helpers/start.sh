#!/usr/bin/env bash
# Builds the head and starts a fresh Nextcloud with honeycomb on a free port; records PID, container ID, port in $EVIDENCE_DIR.
# Usage: bash start.sh (EVIDENCE_DIR set in the environment)   (run from the checkout root)
set -euo pipefail
: "${EVIDENCE_DIR:?EVIDENCE_DIR is not set; fanin sets it, a manual run exports it first}"
mkdir -p "$EVIDENCE_DIR"
[ -f node_modules/.package-lock.json ] || npm ci --no-audit --no-fund >"$EVIDENCE_DIR/npm-ci.log" 2>&1
npm run build >"$EVIDENCE_DIR/build.log" 2>&1
git rev-parse HEAD >"$EVIDENCE_DIR/head.txt"
# A free port whose stub port (+10000) is free too; the run owns both.
for port in $(shuf -i 20000-45000 -n 50); do
  ! ss -ltnH "sport = :$port or sport = :$((port + 10000))" | grep -q . && break
done
echo "$port" >"$EVIDENCE_DIR/port.txt"
echo admin >"$EVIDENCE_DIR/admin-user.txt"
echo honeycomb-verify-admin-password >"$EVIDENCE_DIR/admin-password.txt"
setsid scripts/e2e-server.sh "$port" admin honeycomb-verify-admin-password >"$EVIDENCE_DIR/server.log" 2>&1 &
echo $! >"$EVIDENCE_DIR/pids.txt"
echo "started pid $! on port $port"
