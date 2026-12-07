#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/unique-lines.sh: .gitattributes and list files in, pass or fail out.
set -uo pipefail
cd "$(dirname "$0")" || exit 1

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

failed=0
expect() {
  local name=$1 want=$2 got
  if (cd "$work" && "$OLDPWD/unique-lines.sh") >/dev/null 2>&1; then got=pass; else got=fail; fi
  if [ "$got" != "$want" ]; then
    echo "FAIL $name: want $want got $got"
    failed=1
  fi
}

printf '# comment\nLIST.md merge=union\nother.md text\n' >"$work/.gitattributes"
printf '# List\n\n- one\n- two\n' >"$work/LIST.md"
expect unique-lines pass
printf '# List\n\n- one\n- two\n- one\n' >"$work/LIST.md"
expect duplicated-line fail
printf '# List\n\n## A\n\n- one\n\n## B\n\n- two\n' >"$work/LIST.md"
printf '# List\n\n## A\n\n## A\n\n- two\n' >"$work/LIST.md"
expect repeated-heading pass
printf '| a | b |\n|---|---|\n| x | y |\n| x | y |\n' >"$work/LIST.md"
expect duplicated-table-row fail
printf '# List\n' >"$work/LIST.md"
printf 'LIST.md merge=union\nMISSING.md merge=union\n' >"$work/.gitattributes"
expect listed-file-missing fail
printf 'LIST.md merge=union\n*.md merge=union\n' >"$work/.gitattributes"
expect broad-glob fail
rm "$work/.gitattributes"
expect gitattributes-missing fail

# The real files pass.
if ! (cd .. && scripts/unique-lines.sh) >/dev/null 2>&1; then
  echo "FAIL the repository's union-merged files have a duplicated line"
  failed=1
fi

exit $failed
