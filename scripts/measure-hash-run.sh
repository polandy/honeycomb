#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Measures the server hash run (SERIES-011) on a library of RAW+JPEG pairs: the walk, the cost per photo, a full run and an incremental one.
# Usage: scripts/measure-hash-run.sh <port> <admin user> [pairs] [width] [height], against a running scripts/e2e-server.sh <port>
set -euo pipefail
cd "$(dirname "$0")/.." || exit 1

source scripts/e2e-names.sh
CONTAINER=$(e2e_container "$1")
USER_ID=$2
PAIRS=${3:-1000}
WIDTH=${4:-6000}
HEIGHT=${5:-4000}
FIXTURE=/HashMeasure

as_web() { docker exec -u www-data "$CONTAINER" "$@"; }
timed() {
  local started=$SECONDS
  "$@"
  echo "($((SECONDS - started)) s)"
}

docker cp scripts/measure-hash-run.php "$CONTAINER:/tmp/measure-hash-run.php"
as_web php /tmp/measure-hash-run.php "$USER_ID" photos "$FIXTURE" "$PAIRS" "$WIDTH" "$HEIGHT"
as_web php /tmp/measure-hash-run.php "$USER_ID" walk "$FIXTURE"
as_web php /tmp/measure-hash-run.php "$USER_ID" split "$FIXTURE"
echo "Full run:"
timed as_web php occ honeycomb:hashes "$USER_ID" "$FIXTURE" | tail -2
echo "Second run, nothing changed:"
timed as_web php occ honeycomb:hashes "$USER_ID" "$FIXTURE" | tail -1
