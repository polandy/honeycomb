#!/usr/bin/env bash
# Read-only: is this instance the recorded process, the head's build, on the run's port, installed, with honeycomb enabled? Exit 1 names the failure.
# Usage: bash doctor.sh (EVIDENCE_DIR set in the environment)
set -euo pipefail
: "${EVIDENCE_DIR:?EVIDENCE_DIR is not set; fanin sets it, a manual run exports it first}"
PORT=$(<"$EVIDENCE_DIR/port.txt"); PID=$(<"$EVIDENCE_DIR/pids.txt"); CID=$(<"$EVIDENCE_DIR/cid.txt")
fail() { echo "DOCTOR FAIL: $1" >&2; exit 1; }
ps -p "$PID" -o args= | grep -q "docker run" || fail "recorded PID $PID is not the docker run client"
[ "$(git rev-parse HEAD)" = "$(<"$EVIDENCE_DIR/head.txt")" ] || fail "checkout moved since the build"
[ -z "$(git status --porcelain --untracked-files=no -- . ":!.claude")" ] || fail "tracked files changed since the build"
docker inspect --format '{{.State.Running}} {{index .Config.Labels "honeycomb.e2e.owner"}}' "$CID" | grep -q "^true $PID@" || fail "container $CID is not running for PID $PID"
docker inspect --format '{{range .Mounts}}{{.Source}}={{.Destination}} {{end}}' "$CID" | grep -q "$PWD=/var/www/html/custom_apps/honeycomb" || fail "container does not mount this checkout"
[ "$(curl -fsS "http://localhost:$PORT/status.php" | tee "$EVIDENCE_DIR/status.json" | grep -o '"installed":true')" ] || fail "Nextcloud is not installed"
docker exec -u www-data "$CID" php occ app:list --enabled | grep -q "honeycomb: $(sed -n 's:.*<version>\(.*\)</version>.*:\1:p' appinfo/info.xml)" || fail "honeycomb is not enabled at the checkout's version"
echo "doctor ok: pid $PID, container $CID, port $PORT"
