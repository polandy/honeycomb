#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/doc-duty.sh: changed paths and a message in, pass or fail out.
set -uo pipefail
cd "$(dirname "$0")" || exit 1

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/docs/user"
touch "$work/docs/user/deleting.md" "$work/docs/user/sidecars.md"
cat >"$work/map" <<'MAP'
# comment

lib/Service/Trash/* -> docs/user/deleting.md
lib/Service/Sidecar/* -> docs/user/sidecars.md
lib/Other/* -> docs/user/deleting.md
MAP

failed=0
run() { (cd "$work" && DOC_DUTY_MAP=${MAP_FILE-map} SPEC_MESSAGE=$message SPEC_HEAD_REF=${HEAD_REF-} "$OLDPWD/doc-duty.sh") >"$work/out" 2>&1; }
expect() {
  local name=$1 want=$2 message=$3 got
  shift 3
  if printf '%s\n' "$@" | run; then got=pass; else got=fail; fi
  if [ "$got" != "$want" ]; then
    echo "FAIL $name: want $want got $got"
    failed=1
  fi
}

trash=lib/Service/Trash/TrashService.php
doc=docs/user/deleting.md
expect nothing pass ''
expect unmapped-path pass '' lib/Service/Hash/Hasher.php
expect mapped-without-doc fail '' "$trash"
expect mapped-with-doc pass '' "$trash" "$doc"
expect other-doc-changed fail '' "$trash" docs/user/sidecars.md
expect exception-with-reason pass "Docs-Unchanged: $doc pure rename" "$trash"
expect exception-without-reason fail "Docs-Unchanged: $doc" "$trash"
expect exception-for-other-doc fail 'Docs-Unchanged: docs/user/sidecars.md reason' "$trash"
expect exception-prefix-doc fail "Docs-Unchanged: $doc.bak reason" "$trash"
expect crlf-exception pass $"Docs-Unchanged: $doc reason\r" "$trash"
expect quoted-exception fail "see \`Docs-Unchanged: $doc reason\`" "$trash"
expect one-rule-unmet fail '' "$trash" lib/Service/Sidecar/Writer.php "$doc"
expect two-rules-one-doc-met pass '' lib/Other/X.php "$doc"

expect mapped-without-doc-reports-path fail '' "$trash"
grep -q "^$trash changed but $doc did not\.$" "$work/out" || { echo "FAIL message names path and doc"; failed=1; }

release=release-please--branches--main--components--honeycomb
HEAD_REF=$release expect release-pr-exempt pass '' "$trash"
HEAD_REF=feat/release-please--branches-- expect other-branch-enforced fail '' "$trash"

printf 'lib/x/* -> docs/user/missing.md\n' >"$work/bad"
MAP_FILE=bad expect missing-doc fail ''
printf 'lib/x/* docs/user/deleting.md\n' >"$work/bad"
MAP_FILE=bad expect malformed-rule fail ''

# The real map must parse and name existing documents.
if ! (cd .. && : | scripts/doc-duty.sh) >/dev/null 2>&1; then
  echo "FAIL the repository's doc-duty.map is invalid"
  failed=1
fi

# The real map asks for a document when the database layer or a command changes.
real() {
  local name=$1 want=$2 got
  shift 2
  if (cd .. && printf '%s\n' "$@" | DOC_DUTY_MAP=docs/dev/doc-duty.map SPEC_MESSAGE= scripts/doc-duty.sh) >/dev/null 2>&1; then got=pass; else got=fail; fi
  if [ "$got" != "$want" ]; then
    echo "FAIL $name: want $want got $got"
    failed=1
  fi
}
real db-without-doc fail lib/Db/AppDataMapper.php
real db-with-doc pass lib/Db/AppDataMapper.php docs/dev/state-matrix.md
real migration-without-doc fail lib/Migration/Version1000Date20260101000000.php
real migration-with-docs pass lib/Migration/Version1000Date20260101000000.php docs/dev/state-matrix.md docs/user/admin/updating.md
real command-without-doc fail lib/Command/Cleanup.php
real command-with-doc pass lib/Command/Cleanup.php docs/user/admin/apps-and-commands.md

if ! (set -o pipefail; cd "$work" && seq 1 200000 | sed 's|^|docs/plan-|' |
  SPEC_HEAD_REF=$release "$OLDPWD/doc-duty.sh") >/dev/null 2>&1; then
  echo "FAIL release-pr-large-input: producer got SIGPIPE"
  failed=1
fi

exit $failed
