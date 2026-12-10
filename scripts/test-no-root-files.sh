#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Test for scripts/no-root-files.sh: a file of the checked owner fails the check and is named; other trees pass.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/sub"
touch "$work/sub/file"
failed=0
check() {
  if [ "$2" != "$3" ]; then
    echo "FAIL $1: want '$2' got '$3'"
    failed=1
  fi
}

# An unprivileged caller cannot make a root-owned file, so the owner is injected: the caller's own name stands for root.
own=$(id -un)
got=$(NO_ROOT_FILES_USER="$own" scripts/no-root-files.sh "$work" 2>&1)
check detects-owned-file 1 "$?"
check names-the-file yes "$([[ $got == *./sub/file* ]] && echo yes || echo no)"
check other-owner-passes 0 "$(NO_ROOT_FILES_USER=nobody-such-user scripts/no-root-files.sh "$work" >/dev/null 2>&1 && echo 0 || echo 1)"
[ "$(id -u)" -eq 0 ] || check default-owner-passes 0 "$(scripts/no-root-files.sh "$work" >/dev/null 2>&1 && echo 0 || echo 1)"
check missing-dir-fails 1 "$(scripts/no-root-files.sh "$work/missing" >/dev/null 2>&1 && echo 0 || echo 1)"
exit $failed
