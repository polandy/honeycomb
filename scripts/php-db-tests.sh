#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Runs tests/php-db in a fresh Nextcloud (HONEYCOMB_DB, HONEYCOMB_DB_NEXTCLOUD), the canary in the other image too (ADR 0049); arguments go to PHPUnit.
set -euo pipefail
cd "$(dirname "$0")/.." || exit 1

source scripts/nextcloud-images.sh
source scripts/e2e-names.sh
source scripts/database.sh

# HONEYCOMB_DB_IMAGE names one other image (the nightly next-major job, ADR 0070): only the canary runs, in that image.
override=${HONEYCOMB_DB_IMAGE:-}
# HONEYCOMB_DB_GROUP names one group phpunit-db.xml excludes (the nightly scale job): only it runs, in the selected image.
group=${HONEYCOMB_DB_GROUP:-}
SELECTED=${HONEYCOMB_DB_NEXTCLOUD:-newest}
case "$SELECTED" in
  oldest | newest) ;;
  *) echo "HONEYCOMB_DB_NEXTCLOUD must be oldest or newest" >&2 && exit 1 ;;
esac

# Prints the image CI loaded from its cache when there is one, else the pinned registry image.
image_for() {
  local tag
  tag=$(e2e_cached_image_tag "$1")
  if docker image inspect "$tag" >/dev/null 2>&1; then echo "$tag"; else image_resolve "$(e2e_nextcloud_image "$1")"; fi
}

run_id=$$
trap 'database_stop "$run_id"' EXIT
# Runs PHPUnit in a fresh container of IMAGE on a fresh database, which a second Nextcloud version could not share.
run_phpunit() {
  local image=$1 status=0
  shift
  database_start "$run_id" || return 1
  # docker-user-exempt: Nextcloud needs root inside and the checkout mount is :ro
  docker run --rm --label "$(e2e_owner_label)" "${DATABASE_DOCKER_ARGS[@]}" -e NEXTCLOUD_ADMIN_USER=admin -e NEXTCLOUD_ADMIN_PASSWORD=admin \
    -e NEXTCLOUD_UPDATE=1 -e PHPUNIT_ARGS="$*" -v "$PWD:/var/www/html/custom_apps/honeycomb:ro" "$image" \
    sh -c '/entrypoint.sh true && su -s /bin/sh www-data -c "php occ app:enable honeycomb && cd custom_apps/honeycomb && php vendor/bin/phpunit -c phpunit-db.xml $PHPUNIT_ARGS"' || status=$?
  database_stop "$run_id"
  return $status
}

if [ -n "$override" ]; then
  run_phpunit "$override" --group canary
  exit $?
fi

if [ -n "$group" ]; then
  run_phpunit "$(image_for "$SELECTED")" --group "$group" "$@"
  exit $?
fi

run_phpunit "$(image_for "$SELECTED")" "$@"

# The full suite already ran the canary in the selected image; the other one covers the rest (ADR 0049).
for version in oldest newest; do
  [ "$version" = "$SELECTED" ] && continue
  run_phpunit "$(image_for "$version")" --group canary
done
