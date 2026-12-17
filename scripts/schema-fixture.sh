#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Writes tests/fixtures/schema/honeycomb-<version>.json: the schema the migrations of tag v<version> build, in a throwaway Nextcloud.
# Usage: scripts/schema-fixture.sh <version>; a release adds the fixture of its own version once it is tagged or its migrations are final.
set -euo pipefail
cd "$(dirname "$0")/.." || exit 1

source scripts/nextcloud-images.sh
source scripts/e2e-names.sh

version=${1:-}
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "usage: scripts/schema-fixture.sh <version>, e.g. 0.6.0" >&2; exit 1; }
# A release pull request has no tag yet: HEAD then holds the version's migrations.
ref=v$version
git rev-parse --verify --quiet "$ref^{tree}" >/dev/null || ref=HEAD
out=tests/fixtures/schema/honeycomb-$version.json

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
mkdir "$work/app" "$work/out"
chmod 777 "$work/out"
git archive "$ref" appinfo lib | tar -x -C "$work/app"

# docker-user-exempt: Nextcloud needs root inside, the checkout mounts are :ro and /out is a temp dir
docker run --rm --label "$(e2e_owner_label)" --network none -e SQLITE_DATABASE=nextcloud \
  -e NEXTCLOUD_ADMIN_USER=admin -e NEXTCLOUD_ADMIN_PASSWORD=admin -e NEXTCLOUD_UPDATE=1 \
  -v "$work/app:/var/www/html/custom_apps/honeycomb:ro" \
  -v "$work/out:/out" \
  -v "$PWD/tests/php-db/SchemaSnapshot.php:/snapshot/SchemaSnapshot.php:ro" \
  -v "$PWD/scripts/schema-fixture.php:/snapshot/schema-fixture.php:ro" \
  "$(image_resolve "$(e2e_nextcloud_image newest)")" \
  sh -c '/entrypoint.sh true >&2 && su -s /bin/sh www-data -c "cd /var/www/html && php occ app:enable honeycomb >&2 && php /snapshot/schema-fixture.php /snapshot/SchemaSnapshot.php /out/fixture.json"' >&2
mv "$work/out/fixture.json" "$out"
echo "$out"
