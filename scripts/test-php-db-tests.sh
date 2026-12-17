#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Test for scripts/php-db-tests.sh: the full suite in the selected image, the canary in the other, an unknown image fails early, a named group alone.
set -uo pipefail
export IMAGE_MIRRORS=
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
# A cached image is present only when the test says so.
[ "$1" = image ] && [ "$2" = inspect ] && [ "$3" = "${DOCKER_CACHED_TAG:-none}" ] && exit 0
[ "$1" = image ] && [ "$2" = inspect ] && exit 1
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

# A second Nextcloud would find the first one's schema, so each image gets a fresh server database.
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

# HONEYCOMB_DB_IMAGE runs only the canary, in that one image.
: >"$work/docker.log"
env HONEYCOMB_DB_IMAGE=nextcloud:next-test PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker.log" HONEYCOMB_E2E_OWNER="7@test-host" \
  scripts/php-db-tests.sh >/dev/null 2>&1
check override-one-run 1 "$(runs)"
check override-canary-only 1 "$(arg "|PHPUNIT_ARGS=--group canary|" "$(line_for "nextcloud:next-test")")"

# HONEYCOMB_DB_GROUP runs only that group, in the selected image, without the canary.
: >"$work/docker.log"
env HONEYCOMB_DB_GROUP=scale PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker.log" HONEYCOMB_E2E_OWNER="7@test-host" \
  HONEYCOMB_DB_NEXTCLOUD=newest scripts/php-db-tests.sh >/dev/null 2>&1
check group-one-run 1 "$(runs)"
check group-only 1 "$(arg "|PHPUNIT_ARGS=--group scale|" "$(line_for "$NEWEST_NEXTCLOUD_IMAGE")")"

# An image CI loaded from its cache is used instead of the registry image.
cached=$(e2e_cached_image_tag newest)
: >"$work/docker.log"
env HONEYCOMB_DB_GROUP=scale DOCKER_CACHED_TAG="$cached" PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker.log" HONEYCOMB_E2E_OWNER="7@test-host" \
  HONEYCOMB_DB_NEXTCLOUD=newest scripts/php-db-tests.sh >/dev/null 2>&1
check cached-image-used 1 "$(arg "|PHPUNIT_ARGS=--group scale|" "$(line_for "$cached")")"

exit $failed
