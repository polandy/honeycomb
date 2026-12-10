#!/usr/bin/env bash
# Runs one journey (helpers/journeys/<name>.mjs) in the pinned Playwright container against the run port.
# Usage: bash drive.sh (EVIDENCE_DIR set in the environment) <journey>   (run from the checkout root)
set -euo pipefail
: "${EVIDENCE_DIR:?EVIDENCE_DIR is not set; fanin sets it, a manual run exports it first}"
IMAGE=mcr.microsoft.com/playwright:v1.65.1-noble
mkdir -p "$EVIDENCE_DIR/$1"
docker run --rm --network host --user "$(id -u):$(id -g)" \
  -e PORT="$(<"$EVIDENCE_DIR/port.txt")" -e ADMIN_USER="$(<"$EVIDENCE_DIR/admin-user.txt")" -e ADMIN_PASSWORD="$(<"$EVIDENCE_DIR/admin-password.txt")" -e OUT=/evidence/"$1" \
  -v "$PWD/node_modules:/work/node_modules:ro" -v "$PWD/tests/fixtures/images:/work/fixtures:ro" \
  -v "$PWD/.claude/skills/verify-honeycomb/helpers/journeys:/work/journeys:ro" -v "$EVIDENCE_DIR:/evidence" \
  -w /work "$IMAGE" node "journeys/$1.mjs"
