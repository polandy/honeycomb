#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails when a container left a root-owned file in the checkout, which no one but root could delete.
# Usage: [NO_ROOT_FILES_USER=<owner>] scripts/no-root-files.sh [<dir>]  (the owner defaults to root)
set -uo pipefail
cd "${1:-$(dirname "$0")/..}" || exit 1

found=$(find . -xdev -user "${NO_ROOT_FILES_USER:-root}")
[ -z "$found" ] || {
  echo "files of ${NO_ROOT_FILES_USER:-root} in the checkout (a docker run is missing --user):" >&2
  echo "$found" | head -n 20 >&2
  exit 1
}
