#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Measures the selection-folders scan (SELFOLDERS-002) on a generated library: 80 originals and a Selektion of 10 copies per trip.
# Usage: scripts/measure-selection-scan.sh <port> <admin user> [trips] [folders], against a running scripts/e2e-server.sh <port>
set -euo pipefail
cd "$(dirname "$0")/.." || exit 1

source scripts/e2e-names.sh
CONTAINER=$(e2e_container "$1")
USER_ID=$2
TRIPS=${3:-250}
FOLDERS=${4:-200}
FIXTURE=SelectionMeasure
DATA=/var/www/html/data/$USER_ID/files

as_web() { docker exec -u www-data "$CONTAINER" "$@"; }

docker cp scripts/measure-selection-scan.php "$CONTAINER:/tmp/measure-selection-scan.php"
if ! as_web test -d "$DATA/$FIXTURE"; then
  as_web php /tmp/measure-selection-scan.php "$USER_ID" photos "$DATA" "$FIXTURE" "$TRIPS"
  as_web php occ files:scan "$USER_ID" --path="$USER_ID/files/$FIXTURE" >/dev/null
fi
echo "First scan of $FOLDERS folders:"
as_web php /tmp/measure-selection-scan.php "$USER_ID" scan "$FIXTURE" "$FOLDERS" fresh
echo "Scan again, nothing changed:"
as_web php /tmp/measure-selection-scan.php "$USER_ID" scan "$FIXTURE" "$FOLDERS"
