#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Test for scripts/php-db-tests.sh: it runs the full PHP tests in the selected Nextcloud image and the
# FileCacheLibrary canary in the other one, so every version CI covers runs the raw oc_filecache
# queries; an unknown image fails before Docker runs.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failed=0
check() {
  if [ "$2" != "$3" ]; then
    echo "FAIL $1: want '$2' got '$3'"
    failed=1
  fi
}

source scripts/nextcloud-images.sh

# Docker only records its arguments, each ended by |; SQLite needs no database container, so one stub is enough.
mkdir "$work/bin"
cat >"$work/bin/docker" <<'STUB'
#!/bin/sh
printf '%s|' "$@" >>"$DOCKER_LOG" && echo >>"$DOCKER_LOG"
[ "$1" = inspect ] && echo healthy
[ "$1" = run ] && [ -n "${DOCKER_FAIL_RUN:-}" ] && exit 3
exit 0
STUB
chmod +x "$work/bin/docker"

# Runs php-db-tests.sh for IMAGE (the full-suite image) with the PHPUnit arguments.
run() {
  local image=$1
  shift
  : >"$work/docker.log"
  PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker.log" HONEYCOMB_E2E_OWNER="7@test-host" \
    HONEYCOMB_DB_NEXTCLOUD="$image" scripts/php-db-tests.sh "$@" >/dev/null 2>&1
}
# The default is what runs without HONEYCOMB_DB_NEXTCLOUD in the environment.
run_default() {
  : >"$work/docker.log"
  env -u HONEYCOMB_DB_NEXTCLOUD PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker.log" \
    HONEYCOMB_E2E_OWNER="7@test-host" scripts/php-db-tests.sh "$@" >/dev/null 2>&1
}
runs() { grep -c '^run|' "$work/docker.log"; }
line_for() { grep -F -- "$1" "$work/docker.log"; }
arg() { grep -cF -- "$1" <<<"$2"; }

run_default
check default-two-images 2 "$(runs)"
check default-full-suite-newest 1 "$(arg "|PHPUNIT_ARGS=|" "$(line_for "$NEWEST_NEXTCLOUD_IMAGE")")"
check default-canary-oldest 1 "$(arg "|PHPUNIT_ARGS=--group canary|" "$(line_for "$OLDEST_NEXTCLOUD_IMAGE")")"

run newest --group bench
check newest-full-suite-args 1 "$(arg "|PHPUNIT_ARGS=--group bench|" "$(line_for "$NEWEST_NEXTCLOUD_IMAGE")")"
check newest-canary-oldest 1 "$(arg "|PHPUNIT_ARGS=--group canary|" "$(line_for "$OLDEST_NEXTCLOUD_IMAGE")")"

run oldest
check oldest-two-images 2 "$(runs)"
check oldest-full-suite 1 "$(arg "|PHPUNIT_ARGS=|" "$(line_for "$OLDEST_NEXTCLOUD_IMAGE")")"
check oldest-canary-newest 1 "$(arg "|PHPUNIT_ARGS=--group canary|" "$(line_for "$NEWEST_NEXTCLOUD_IMAGE")")"

# A server database (not SQLite) is started afresh for each image: a second Nextcloud on the database
# the first installed would find another version's schema and fail.
: >"$work/docker.log"
HONEYCOMB_DB=postgres PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker.log" HONEYCOMB_E2E_OWNER="7@test-host" \
  scripts/php-db-tests.sh >/dev/null 2>&1
check postgres-database-per-image 2 "$(grep -c -- '|--detach|' "$work/docker.log")"

# An unknown image is refused by name before Docker runs.
: >"$work/docker.log"
if PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker.log" HONEYCOMB_E2E_OWNER="7@test-host" \
    HONEYCOMB_DB_NEXTCLOUD=middle scripts/php-db-tests.sh >/dev/null 2>&1; then
  echo "FAIL an unknown HONEYCOMB_DB_NEXTCLOUD must fail"
  failed=1
fi
check unknown-no-docker 0 "$(wc -l <"$work/docker.log")"

# A failed PHPUnit run fails the script and skips the canary in the other image.
: >"$work/docker.log"
if PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker.log" DOCKER_FAIL_RUN=1 HONEYCOMB_E2E_OWNER="7@test-host" \
    HONEYCOMB_DB_NEXTCLOUD=newest scripts/php-db-tests.sh >/dev/null 2>&1; then
  echo "FAIL a failed PHPUnit run must fail the script"
  failed=1
fi
check failed-run-stops 1 "$(runs)"

exit $failed
