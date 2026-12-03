#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Unpacks the release tarball into a clean Nextcloud and enables the app, so a file missing from the package fails here, not for a user.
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
occ() { docker exec -u www-data "$container" php /var/www/html/occ "$@"; }

docker run --detach --rm --name "$container" -e SQLITE_DATABASE=nextcloud \
  -e NEXTCLOUD_ADMIN_USER=admin -e NEXTCLOUD_ADMIN_PASSWORD=admin "${image[@]}" >/dev/null
trap 'docker rm --force --volumes "$container" >/dev/null 2>&1 || true' EXIT

# occ status reports installed only once the entrypoint's install has finished.
for _ in $(seq "$INSTALL_ATTEMPTS"); do
  status=$(occ status 2>/dev/null) && grep -q 'installed: true' <<<"$status" && break
  sleep 2
done
status=$(occ status || true)
grep -q 'installed: true' <<<"$status" || {
  echo "Nextcloud did not finish installing." >&2
  docker logs "$container" >&2
  exit 1
}

docker exec -i -u www-data "$container" tar -xzf - -C /var/www/html/custom_apps <"$tarball"
occ app:enable honeycomb
apps=$(occ app:list)
grep -q '^  - honeycomb:' <<<"$apps" || {
  echo "honeycomb is not in the enabled apps." >&2
  exit 1
}
# Listing the commands info.xml registers loads their classes from the tarball.
commands=$(occ list honeycomb --raw)
grep -q '^honeycomb:' <<<"$commands" || {
  echo "The package registers no honeycomb occ command." >&2
  exit 1
}
echo "$tarball installs and enables on $(sed -n 's/^  - version: //p' <<<"$status")."
