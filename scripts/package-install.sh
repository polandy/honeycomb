#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Installs the release tarball into a clean Nextcloud and runs scripts/package-smoke.sh against it, so a file missing from the package fails here, not for a user.
# Usage: scripts/package-install.sh <tarball>; HONEYCOMB_E2E_NEXTCLOUD=oldest|newest picks the image, HONEYCOMB_E2E_IMAGE (CI) a loaded tag.
set -euo pipefail
cd "$(dirname "$0")/.." || exit 1

source scripts/nextcloud-images.sh
tarball=$1
[ -f "$tarball" ] || {
  echo "$tarball is missing: run scripts/package.sh first." >&2
  exit 1
}
read -ra image <<<"$(e2e_server_image "${HONEYCOMB_E2E_NEXTCLOUD:-newest}")"
container=honeycomb-package-install-$$
INSTALL_ATTEMPTS=120
LOG_LINES=20
occ() { docker exec -u www-data "$container" php /var/www/html/occ "$@"; }

bin=$(mktemp -d)
# The image revalidates cached PHP only every 60 s, so an app unpacked over another would run the old code.
printf 'opcache.revalidate_freq=0\n' >"$bin/opcache.ini"
docker run --detach --rm --name "$container" --publish 127.0.0.1::80 -e SQLITE_DATABASE=nextcloud \
  --volume "$bin/opcache.ini:/usr/local/etc/php/conf.d/zz-package-install.ini:ro" \
  -e NEXTCLOUD_ADMIN_USER=admin -e NEXTCLOUD_ADMIN_PASSWORD=admin "${image[@]}" >/dev/null
trap 'docker rm --force --volumes "$container" >/dev/null 2>&1 || true; rm -rf "${bin:?}"' EXIT

port=$(docker port "$container" 80/tcp | head -n 1)
url="http://localhost:${port##*:}"
# occ status reports installed once the entrypoint's install has finished, but Apache starts only after it.
for _ in $(seq "$INSTALL_ATTEMPTS"); do
  status=$(occ status 2>/dev/null) && grep -q 'installed: true' <<<"$status" &&
    curl --silent --fail --output /dev/null "$url/status.php" && break
  sleep 2
done
status=$(occ status || true)
grep -q 'installed: true' <<<"$status" || {
  echo "Nextcloud did not finish installing." >&2
  docker logs "$container" >&2
  exit 1
}

# Merged after the image's apcu.config.php: a per-request cache, so the web server sees what occ changed at once.
printf '<?php\n$CONFIG = [\x27memcache.local\x27 => \x27\\OC\\Memcache\\ArrayCache\x27];\n' >"$bin/zz-package-install.config.php"
docker cp "$bin/zz-package-install.config.php" "$container:/var/www/html/config/"

# The smoke steps reach the container through these; unpack-app first removes the old app, so its files cannot stand in for missing ones.
printf '#!/bin/sh\nexec docker exec -u www-data %s php /var/www/html/occ "$@"\n' "$container" >"$bin/occ"
printf '#!/bin/sh\ndocker exec -u www-data %s rm -rf /var/www/html/custom_apps/honeycomb &&\n  exec docker exec -i -u www-data %s tar -xzf - -C /var/www/html/custom_apps <"$1"\n' \
  "$container" "$container" >"$bin/unpack-app"
chmod +x "$bin/occ" "$bin/unpack-app"
PATH="$bin:$PATH" HONEYCOMB_SMOKE_URL="$url" scripts/package-smoke.sh "$tarball" || {
  echo "The end of the Nextcloud log:" >&2
  log=$(docker exec "$container" tail -n "$LOG_LINES" /var/www/html/data/nextcloud.log 2>&1 || true)
  echo "${log:-(empty: Nextcloud logged no warning or error)}" >&2
  exit 1
}
echo "$tarball installs, upgrades and serves on $(sed -n 's/^  - version: //p' <<<"$status")."
