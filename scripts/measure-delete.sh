#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Measures the trash of orphaned sidecars, directly and as the server job, and of rejected pictures (JPEG, RAW, XMP) per file, step by step, on a fixture of thousands of files.
# Usage: scripts/measure-delete.sh <port> <admin user>, against a running scripts/e2e-server.sh <port>
set -euo pipefail
cd "$(dirname "$0")/.." || exit 1

source scripts/e2e-names.sh
CONTAINER=$(e2e_container "$1")
USER_ID=$2
FIXTURE=delete-fixture
FOLDERS=10
PAIRS_PER_FOLDER=400
ORPHANS_PER_FOLDER=200
REJECTS_PER_FOLDER=100
STEP_SAMPLE=200
JOB_SAMPLE=900
ORPHANS=$((FOLDERS * ORPHANS_PER_FOLDER - STEP_SAMPLE - JOB_SAMPLE))
REJECTS=$((FOLDERS * REJECTS_PER_FOLDER))

as_web() { docker exec -u www-data "$CONTAINER" "$@"; }

as_web sh -c "
  set -e
  cd /var/www/html/data/$USER_ID/files
  rm -rf './${FIXTURE:?}'
  for d in \$(seq $FOLDERS); do
    mkdir -p $FIXTURE/d\$d
    cd $FIXTURE/d\$d
    for i in \$(seq $PAIRS_PER_FOLDER); do : > IMG_\$i.jpg; : > IMG_\$i.cr2; : > IMG_\$i.xmp; done
    for i in \$(seq $ORPHANS_PER_FOLDER); do : > ORPHAN_\$i.xmp; done
    for i in \$(seq $REJECTS_PER_FOLDER); do : > REJECT_\$i.jpg; : > REJECT_\$i.cr2; : > REJECT_\$i.xmp; done
    cd - >/dev/null
  done"
as_web php occ files:scan "$USER_ID" --path="$USER_ID/files/$FIXTURE" >/dev/null
docker cp scripts/measure-delete.php "$CONTAINER:/tmp/measure-delete.php"

as_web php /tmp/measure-delete.php "$USER_ID" orphan-steps "/$FIXTURE" "$STEP_SAMPLE"
as_web php /tmp/measure-delete.php "$USER_ID" orphans "/$FIXTURE" "$ORPHANS"
as_web php /tmp/measure-delete.php "$USER_ID" orphan-job "/$FIXTURE" "$JOB_SAMPLE"
as_web php /tmp/measure-delete.php "$USER_ID" rejects "/$FIXTURE" "$REJECTS"
