#!/usr/bin/env bash
# Blocks until the server log shows Apache serving (install and post-installation hooks done), at most 600 s, else exits 1.
# Usage: EVIDENCE_DIR=<dir> wait-ready.sh
set -euo pipefail
: "${EVIDENCE_DIR:?}"
PORT=$(<"$EVIDENCE_DIR/port.txt")
while read -r line; do
  [[ $line == *"resuming normal operations"* ]] && ready=1 && break
done < <(timeout 600 tail -n +1 -f "$EVIDENCE_DIR/server.log")
[ "${ready:-}" = 1 ] || { echo "not ready in time; see $EVIDENCE_DIR/server.log" >&2; exit 1; }
docker inspect --format '{{.Id}}' "honeycomb-e2e-$PORT" >"$EVIDENCE_DIR/cid.txt"
echo ready
