#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Sourced by scripts/php-db-tests.sh: the database of one Nextcloud container, by HONEYCOMB_DB.
source "$(dirname "${BASH_SOURCE[0]}")/database-images.sh"
source "$(dirname "${BASH_SOURCE[0]}")/image-registry.sh"
DATABASE_NAME=nextcloud
DATABASE_PASSWORD=nextcloud
DATABASE_START_SECONDS=120
DATABASE_PULL_ATTEMPTS=3
DATABASE_PULL_SECONDS=120
DATABASE_PULL_FAILED=75

database_engine() { echo "${HONEYCOMB_DB:-sqlite}"; }
database_container() { echo "honeycomb-db-$1"; }

# Makes the pinned <image> available as its cache tag: a cached tag is used as is, else a bounded pull.
# Not a test retry: no test runs before the image is present. Returns DATABASE_PULL_FAILED when the registry stays silent.
database_ensure_image() {
  local image=$1 tag attempt pulled
  tag=$(database_cache_tag "$image")
  docker image inspect "$tag" >/dev/null 2>&1 && return 0
  for ((attempt = 1; attempt <= DATABASE_PULL_ATTEMPTS; attempt++)); do
    if pulled=$(IMAGE_PULL_SECONDS=$DATABASE_PULL_SECONDS image_resolve "$image"); then
      docker tag "$pulled" "$tag"
      return 0
    fi
  done
  echo "$image: the registry did not answer after $DATABASE_PULL_ATTEMPTS attempts" >&2
  return "$DATABASE_PULL_FAILED"
}

# Runs database container <id> until healthy, on no network so the host's addresses stay (docs/dev/02-workflow.md §2.4).
database_run() {
  local id=$1 image=$2 health=$3
  shift 3
  local name tries
  name=$(database_container "$id")
  database_ensure_image "$image" || return $?
  image=$(database_cache_tag "$image")
  docker run --detach --name "$name" --network none --label "$(e2e_owner_label)" \
    --health-cmd "$health" --health-interval 2s "$@" "$image" "${DATABASE_COMMAND[@]}" >/dev/null || return 1
  for ((tries = 0; tries < DATABASE_START_SECONDS; tries++)); do
    [ "$(docker inspect --format '{{.State.Health.Status}}' "$name")" = healthy ] && return 0
    sleep 1
  done
  echo "the $(database_engine) database did not become healthy within $DATABASE_START_SECONDS seconds" >&2
  return 1
}

# Starts the database for run <id>; DATABASE_DOCKER_ARGS then holds what the Nextcloud container needs.
database_start() {
  local id=$1 name
  name=$(database_container "$id")
  case "$(database_engine)" in
    sqlite) DATABASE_DOCKER_ARGS=(--network none -e "SQLITE_DATABASE=$DATABASE_NAME") ;;
    mariadb)
      DATABASE_COMMAND=(--transaction-isolation=READ-COMMITTED)
      database_run "$id" "$MARIADB_IMAGE" 'healthcheck.sh --connect --innodb_initialized' \
        -e "MARIADB_DATABASE=$DATABASE_NAME" -e "MARIADB_USER=$DATABASE_NAME" \
        -e "MARIADB_PASSWORD=$DATABASE_PASSWORD" -e MARIADB_RANDOM_ROOT_PASSWORD=1 || return $?
      DATABASE_DOCKER_ARGS=(--network "container:$name" -e MYSQL_HOST=127.0.0.1 -e "MYSQL_DATABASE=$DATABASE_NAME" \
        -e "MYSQL_USER=$DATABASE_NAME" -e "MYSQL_PASSWORD=$DATABASE_PASSWORD")
      ;;
    postgres)
      DATABASE_COMMAND=()
      database_run "$id" "$POSTGRES_IMAGE" "pg_isready -h 127.0.0.1 -U $DATABASE_NAME" \
        -e "POSTGRES_DB=$DATABASE_NAME" -e "POSTGRES_USER=$DATABASE_NAME" \
        -e "POSTGRES_PASSWORD=$DATABASE_PASSWORD" || return $?
      DATABASE_DOCKER_ARGS=(--network "container:$name" -e POSTGRES_HOST=127.0.0.1 -e "POSTGRES_DB=$DATABASE_NAME" \
        -e "POSTGRES_USER=$DATABASE_NAME" -e "POSTGRES_PASSWORD=$DATABASE_PASSWORD")
      ;;
    *)
      echo "unknown HONEYCOMB_DB '$(database_engine)'; use sqlite, mariadb or postgres" >&2
      return 1
      ;;
  esac
}

# Removes the database container of run <id>; a run on SQLite has none.
database_stop() {
  [ "$(database_engine)" = sqlite ] && return 0
  docker rm --force --volumes "$(database_container "$1")" >/dev/null 2>&1 || true
}
