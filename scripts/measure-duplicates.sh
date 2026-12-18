#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Measures the duplicate listing (DUPLICATES-002) and the folder pairs (DUPLICATES-008) on a library root of 50,000 empty photos with stored hashes.
# Usage: scripts/measure-duplicates.sh <port> <admin user> [photos], against a running scripts/e2e-server.sh <port>
set -euo pipefail
cd "$(dirname "$0")/.." || exit 1

source scripts/e2e-names.sh
CONTAINER=$(e2e_container "$1")
USER_ID=$2
PHOTOS=${3:-50000}
FIXTURE=duplicates-fixture
PER_FOLDER=500

as_web() { docker exec -u www-data "$CONTAINER" "$@"; }

as_web sh -c "
  set -e
  cd /var/www/html/data/$USER_ID/files
  rm -rf './${FIXTURE:?}'
  for f in \$(seq 0 $((PHOTOS / PER_FOLDER - 1))); do
    mkdir -p $FIXTURE/f\$f
    (cd $FIXTURE/f\$f && seq -f 'IMG_%g.jpg' $PER_FOLDER | xargs touch)
  done"
as_web php occ files:scan "$USER_ID" --path="$USER_ID/files/$FIXTURE" >/dev/null
trap 'as_web php occ config:system:delete query_log_file >/dev/null' EXIT
as_web php occ config:system:set query_log_file --value=/tmp/honeycomb-query.log >/dev/null
docker cp scripts/measure-duplicates.php "$CONTAINER:/tmp/measure-duplicates.php"
as_web php /tmp/measure-duplicates.php "$USER_ID" seed "/$FIXTURE"
as_web php /tmp/measure-duplicates.php "$USER_ID" list "/$FIXTURE"
as_web php /tmp/measure-duplicates.php "$USER_ID" list "/$FIXTURE"
as_web php /tmp/measure-duplicates.php "$USER_ID" pairs "/$FIXTURE"
