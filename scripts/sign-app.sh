#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Writes <app-dir>/appinfo/signature.json with occ integrity:sign-app in a throwaway Nextcloud container.
# Usage: scripts/sign-app.sh <app-dir> <private-key> <certificate>
set -euo pipefail
[ $# -eq 3 ] || {
  echo "Usage: $0 <app-dir> <private-key> <certificate>" >&2
  exit 1
}
# shellcheck source=nextcloud-images.sh
. "$(dirname "$0")/nextcloud-images.sh"

# occ needs an installed instance; SQLite in /tmp is enough to sign. It runs as the caller, so the app dir never gets a root-owned file.
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$(realpath "$1"):/app" -v "$(realpath "$2"):/keys/app.key:ro" \
  -v "$(realpath "$3"):/keys/app.crt:ro" --entrypoint sh "$(image_resolve "$NEWEST_NEXTCLOUD_IMAGE")" -c '
  set -e
  cp -a /usr/src/nextcloud /tmp/nc
  cd /tmp/nc
  php occ maintenance:install --database sqlite --admin-user signer --admin-pass signer -n >/dev/null
  php occ integrity:sign-app --path=/app --privateKey=/keys/app.key --certificate=/keys/app.crt'
