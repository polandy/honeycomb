#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Runs a fresh Nextcloud with this checkout as the honeycomb app, in the foreground for Playwright.
# It runs on the host network, Apache bound to 127.0.0.1:<port>, so no container joins Docker's bridge (docs/dev/02-workflow.md §2.4).
# Usage: scripts/e2e-server.sh <port> <admin user> <admin password>
# Env: HONEYCOMB_E2E_NEXTCLOUD=oldest|newest; HONEYCOMB_E2E_IMAGE (CI) runs a tag from scripts/e2e-image.sh without pulling; HONEYCOMB_E2E_KEEP=1 keeps the container; HONEYCOMB_E2E_PRETTY_URLS=1 serves URLs without /index.php; HONEYCOMB_E2E_DATA_IN_MEMORY=1 keeps the data directory in memory.
set -euo pipefail
cd "$(dirname "$0")/.." || exit 1

source scripts/nextcloud-images.sh
source scripts/e2e-names.sh
e2e_port_valid "$1" || exit 1
NEXTCLOUD_ARGS=$(e2e_server_image "${HONEYCOMB_E2E_NEXTCLOUD:-newest}")
read -ra NEXTCLOUD <<<"$NEXTCLOUD_ARGS"
CONTAINER=$(e2e_container "$1")
TEAM_FOLDERS_VERSION=23.0.1
TEAM_FOLDERS_SHA256=3949e6a45947188090c170c6983aae11a1d66134ec317ffe7b7609062f3aecf3
TEAM_FOLDERS="${XDG_CACHE_HOME:-$HOME/.cache}/honeycomb-e2e/groupfolders-$TEAM_FOLDERS_VERSION"
# A CI runner's link to github.com drops now and then; retry a short connect instead of failing the run.
DOWNLOAD_ATTEMPTS=5
CONNECT_SECONDS=20

# Team folders is no bundled app: fetch the pinned release once under a lock shared by parallel runs, check its sha256 every run (ADR 0030).
mkdir -p "$(dirname "$TEAM_FOLDERS")"
(
  flock 9
  if [ ! -f "$TEAM_FOLDERS.tar.gz" ]; then
    TEAM_FOLDERS_URL="https://github.com/nextcloud-releases/groupfolders/releases/download/v$TEAM_FOLDERS_VERSION/groupfolders-v$TEAM_FOLDERS_VERSION.tar.gz"
    status=$(curl -fsSL --connect-timeout "$CONNECT_SECONDS" --retry "$DOWNLOAD_ATTEMPTS" --retry-all-errors \
      -o "$TEAM_FOLDERS.tar.gz.part" -w '%{http_code}' "$TEAM_FOLDERS_URL") || {
      echo "Team folders download refused: $TEAM_FOLDERS_URL answered HTTP ${status:-none}" >&2
      exit 1
    }
    mv "$TEAM_FOLDERS.tar.gz.part" "$TEAM_FOLDERS.tar.gz"
  fi
  echo "$TEAM_FOLDERS_SHA256  $TEAM_FOLDERS.tar.gz" | sha256sum --check --quiet
  if [ ! -d "$TEAM_FOLDERS" ]; then
    rm -rf "${TEAM_FOLDERS:?}.part" && mkdir "$TEAM_FOLDERS.part"
    tar -xzf "$TEAM_FOLDERS.tar.gz" -C "$TEAM_FOLDERS.part" --strip-components=1
    mv "$TEAM_FOLDERS.part" "$TEAM_FOLDERS"
  fi
) 9>"$TEAM_FOLDERS.lock"

# The port's container belongs to another run while its owner runs; it answers only after its install, so a port probe cannot tell.
OWNER=$(e2e_container_owner "$CONTAINER")
if e2e_owner_alive "$OWNER"; then
  echo "$CONTAINER belongs to the running process $OWNER; choose another HONEYCOMB_E2E_PORT" >&2
  exit 1
fi
docker rm --force --volumes "$CONTAINER" >/dev/null 2>&1 || true
KEEP=()
[ "${HONEYCOMB_E2E_KEEP:-}" = 1 ] && KEEP=(--sig-proxy=false)
# Each trashed file commits to SQLite several times, so on disk the tests are as slow as the machine's disk (docs/dev/02-workflow.md §2.4).
DATA=()
[ "${HONEYCOMB_E2E_DATA_IN_MEMORY:-}" = 1 ] && DATA=(--tmpfs /var/www/html/data:uid=33,gid=33,mode=0770)
# docker-user-exempt: Nextcloud needs root inside and every checkout mount is :ro
exec docker run --rm "${KEEP[@]}" --name "$CONTAINER" --network host -e HONEYCOMB_E2E_PORT="$1" -e HONEYCOMB_E2E_STUB_PORT="$(e2e_stub_port "$1")" --label "$(e2e_owner_label)" \
  -e HONEYCOMB_E2E_PRETTY_URLS="${HONEYCOMB_E2E_PRETTY_URLS:-}" -e SQLITE_DATABASE=nextcloud -e NEXTCLOUD_ADMIN_USER="$2" -e NEXTCLOUD_ADMIN_PASSWORD="$3" \
  -v "$PWD:/var/www/html/custom_apps/honeycomb:ro" \
  -v "$TEAM_FOLDERS:/var/www/html/custom_apps/groupfolders:ro" \
  -v "$PWD/tests/e2e/nextcloud/post-installation:/docker-entrypoint-hooks.d/post-installation:ro" \
  -v "$PWD/tests/e2e/nextcloud/apache/request-timing.conf:/etc/apache2/conf-enabled/honeycomb-request-timing.conf:ro" \
  -v "$PWD/tests/e2e/nextcloud/apache/ports.conf:/etc/apache2/ports.conf:ro" \
  -v "$PWD/tests/e2e/nextcloud/apache/000-default.conf:/etc/apache2/sites-available/000-default.conf:ro" \
  "${DATA[@]}" "${NEXTCLOUD[@]}"
