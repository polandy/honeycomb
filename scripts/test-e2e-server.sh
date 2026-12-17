#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Test for scripts/e2e-server.sh: a refused Team folders download names the URL and the status and exits non-zero.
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

mkdir "$work/bin"
printf '#!/bin/sh\nprintf 403\nexit 22\n' >"$work/bin/curl"
printf '#!/bin/sh\nexit 0\n' >"$work/bin/docker"
chmod +x "$work/bin/curl" "$work/bin/docker"
url=https://github.com/nextcloud-releases/groupfolders/releases/download/v23.0.1/groupfolders-v23.0.1.tar.gz
out=$(PATH="$work/bin:$PATH" XDG_CACHE_HOME="$work/cache" scripts/e2e-server.sh 8999 admin secret 2>&1)
check refused-download-exits-non-zero 1 "$?"
check refused-download-names-url-and-status "Team folders download refused: $url answered HTTP 403" "$out"

exit "$failed"
