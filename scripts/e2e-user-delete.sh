#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails when an e2e file other than the shared helpers runs user:add or user:delete (docs/dev/03-coding-standards.md).
# Usage: scripts/e2e-user-delete.sh [<spec dir>]
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

dir=${1:-tests/e2e}
[ -d "$dir" ] || { echo "$dir: no such directory"; exit 1; }

failed=0
while IFS=: read -r file line text; do
  [ "$file" = "$dir/server.ts" ] && continue
  case $text in
    *user:delete*) use='delete the user with deleteUser' ;;
    *) use='add the user with addUser' ;;
  esac
  echo "$file:$line: $use of tests/e2e/server.ts, which waits for the open requests first"
  failed=1
done < <(grep -rnE --include='*.ts' 'user:(add|delete)' "$dir")
exit $failed
