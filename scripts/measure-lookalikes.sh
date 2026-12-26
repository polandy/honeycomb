#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Measures the look-up of one photo's copies and similar photos (DUPLICATES-009) in a library root of 50,000 empty photos with stored hashes.
# Usage: scripts/measure-lookalikes.sh <port> <admin user> [seed], against a running scripts/e2e-server.sh <port>; `seed` builds the library first
set -euo pipefail
cd "$(dirname "$0")/.." || exit 1

source scripts/e2e-names.sh
CONTAINER=$(e2e_container "$1")
USER_ID=$2
FIXTURE=lookalikes-fixture
YEARS=10
FOLDERS_PER_YEAR=10
PER_FOLDER=500

as_web() { docker exec -u www-data "$CONTAINER" "$@"; }

if [ "${3:-}" = seed ]; then
  as_web sh -c "
    set -e
    cd /var/www/html/data/$USER_ID/files
    for y in \$(seq $YEARS); do for f in \$(seq $FOLDERS_PER_YEAR); do
      mkdir -p $FIXTURE/y\$y/f\$f
      (cd $FIXTURE/y\$y/f\$f && seq -f 'IMG_%g.jpg' $PER_FOLDER | xargs touch && seq -f 'IMG_%g.jpg.xmp' 10 10 $PER_FOLDER | xargs touch)
    done; done"
  as_web php occ files:scan "$USER_ID" --path="$USER_ID/files/$FIXTURE" >/dev/null
fi
docker cp scripts/measure-lookalikes.php "$CONTAINER:/tmp/measure-lookalikes.php"
if [ "${3:-}" = seed ]; then as_web php /tmp/measure-lookalikes.php "$USER_ID" seed "/$FIXTURE"; fi
trap 'as_web php occ config:system:delete query_log_file >/dev/null' EXIT
as_web php occ config:system:set query_log_file --value=/tmp/honeycomb-query.log >/dev/null
for photo in plain exact near; do
  as_web php /tmp/measure-lookalikes.php "$USER_ID" "$photo" "/$FIXTURE"
done
