#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Test for scripts/database.sh: per-engine settings, a removable database and no container on Docker's bridge.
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

# The stub records every call, answers a health check as healthy and keeps a list of local images in FAKE_IMAGES.
# A pull succeeds from attempt FAKE_PULL_OK_ON on and never when it is unset.
mkdir "$work/bin"
cat >"$work/bin/docker" <<'STUB'
#!/bin/sh
echo "$*" >>"$DOCKER_LOG"
case "$1" in
  inspect) echo healthy ;;
  image) grep -qxF -- "$3" "$FAKE_IMAGES" 2>/dev/null || exit 1 ;;
  pull)
    [ -n "${FAKE_PULL_OK_ON:-}" ] && [ "$(grep -c '^pull ' "$DOCKER_LOG")" -ge "$FAKE_PULL_OK_ON" ] || exit 1
    ;;
  tag) echo "$3" >>"$FAKE_IMAGES" ;;
esac
exit 0
STUB
chmod +x "$work/bin/docker"

# Runs database_start and database_stop of ENGINE for run 8190; prints the Nextcloud arguments.
run() {
  : >"$work/docker.log"
  : >"$work/images"
  FAKE_IMAGES="$work/images" FAKE_PULL_OK_ON=1 PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker.log" HONEYCOMB_DB="$1" HONEYCOMB_E2E_OWNER="7@test-host" \
    bash -c 'source scripts/e2e-names.sh; source scripts/database.sh; database_start 8190 && echo "${DATABASE_DOCKER_ARGS[*]}"; database_stop 8190'
}
calls() { grep -c -e "$1" "$work/docker.log"; }

check sqlite-args "--network none -e SQLITE_DATABASE=nextcloud" "$(run sqlite)"
check sqlite-no-docker 0 "$(calls .)"
check default-is-sqlite "--network none -e SQLITE_DATABASE=nextcloud" "$(env -u HONEYCOMB_DB PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker.log" bash -c 'source scripts/e2e-names.sh; source scripts/database.sh; database_start 8190 && echo "${DATABASE_DOCKER_ARGS[*]}"')"

mariadb_args=$(run mariadb)
check mariadb-host 1 "$(grep -c -- '-e MYSQL_HOST=127.0.0.1 ' <<<"$mariadb_args ")"
check mariadb-database 1 "$(grep -c -- '-e MYSQL_DATABASE=nextcloud' <<<"$mariadb_args")"
check mariadb-network 1 "$(grep -c -- '--network container:honeycomb-db-8190' <<<"$mariadb_args")"
check mariadb-no-sqlite 0 "$(grep -c SQLITE <<<"$mariadb_args")"
check mariadb-no-network 0 "$(calls '^network')"
check mariadb-off-the-bridge 1 "$(calls '^run .*--network none ')"
check mariadb-image-pinned 1 "$(calls "^pull mariadb:.*@sha256:")"
check mariadb-runs-the-cached-tag 1 "$(calls '^run .* honeycomb-database:[0-9a-f]\{64\} ')"
check mariadb-labelled 1 "$(calls '^run .*--label honeycomb.e2e.owner=7@test-host')"
check mariadb-waits-healthy 1 "$(calls '^inspect')"
check mariadb-removed 1 "$(calls '^rm --force --volumes honeycomb-db-8190')"

postgres_args=$(run postgres)
check postgres-host 1 "$(grep -c -- '-e POSTGRES_HOST=127.0.0.1 ' <<<"$postgres_args ")"
check postgres-network 1 "$(grep -c -- '--network container:honeycomb-db-8190' <<<"$postgres_args")"
check postgres-off-the-bridge 1 "$(calls '^run .*--network none ')"
check postgres-database 1 "$(grep -c -- '-e POSTGRES_DB=nextcloud' <<<"$postgres_args")"
check postgres-image-pinned 1 "$(calls "^pull postgres:.*@sha256:")"
check postgres-removed 1 "$(calls '^rm --force --volumes honeycomb-db-8190')"

check unknown-engine-fails 1 "$(PATH="$work/bin:$PATH" HONEYCOMB_DB=oracle bash -c 'source scripts/e2e-names.sh; source scripts/database.sh; database_start 8190' >/dev/null 2>&1 && echo 0 || echo 1)"

# Ensures MARIADB_IMAGE with FAKE_IMAGES holding $1 (one image per line) and the pull succeeding from attempt $2;
# prints the exit status, the number of pull attempts and stderr.
ensure() {
  local status=0 err
  : >"$work/docker.log"
  printf '%s' "$1" >"$work/images"
  err=$(FAKE_IMAGES="$work/images" FAKE_PULL_OK_ON=$2 PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker.log" \
    bash -c 'source scripts/database.sh; database_ensure_image "$MARIADB_IMAGE"' 2>&1 >/dev/null) || status=$?
  echo "$status $(calls '^pull ') $err"
}
tag_of() { bash -c 'source scripts/database.sh; database_cache_tag "$1"' _ "$1"; }
mariadb=$(bash -c 'source scripts/database.sh; echo "$MARIADB_IMAGE"')
tag=$(tag_of "$mariadb")
other_tag=honeycomb-database:$(printf '0%.0s' {1..64})

check cache-hit-pulls-nothing "0 0 " "$(ensure "$tag"$'\n' 1)"
check pull-succeeds-on-attempt-2 "0 2 " "$(ensure '' 2)"
check pull-tags-the-image "$tag" "$(grep -F "$tag" "$work/images")"
check cache-of-another-digest-is-not-used "0 1 " "$(ensure "$other_tag"$'\n' 1)"
never=$(ensure '' '')
check pull-never-succeeds-is-bounded-and-distinct "75 3" "${never%% [!0-9]*}"
check pull-failure-names-the-image-in-one-line 1 "$(grep -c -F "$mariadb: the registry did not answer" <<<"$never")"
check pull-failure-message-is-one-line 1 "$(grep -c . <<<"${never#* * }")"

start_status=0
HONEYCOMB_DB=mariadb FAKE_IMAGES="$work/images" PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker.log" \
  bash -c 'source scripts/e2e-names.sh; source scripts/database.sh; database_start 8190' >/dev/null 2>&1 || start_status=$?
check start-passes-the-pull-failure-code 75 "$start_status"

exit $failed
