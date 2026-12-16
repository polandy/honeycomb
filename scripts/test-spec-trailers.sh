#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/spec-trailers.sh: changed paths and a message in, pass or fail out.
set -uo pipefail
cd "$(dirname "$0")" || exit 1
here=$PWD

work=$(mktemp -d)
trap 'rm -rf "$work" "${repo:-}"' EXIT
mkdir -p "$work/docs/dev/specs/grid"
printf -- '- Status: implemented\n' >"$work/docs/dev/specs/grid/GRID-001-grid.md"
printf -- '- Status: accepted\n' >"$work/docs/dev/specs/grid/GRID-002-later.md"

failed=0
expect() {
  local name=$1 want=$2 message=$3 got
  shift 3
  if printf '%s\n' "$@" | (cd "$work" && SPEC_MESSAGE=$message SPEC_HEAD_REF=${HEAD_REF-} "$OLDPWD/spec-trailers.sh") >/dev/null 2>&1
  then got=pass; else got=fail; fi
  if [ "$got" != "$want" ]; then
    echo "FAIL $name: want $want got $got"
    failed=1
  fi
}

spec=docs/dev/specs/grid/GRID-001-grid.md
expect nothing pass ''
expect docs-only pass '' docs/dev/plan.md
expect code-without-spec fail '' src/logic/cull.ts
expect php-without-spec fail '' lib/Service/Trash/TrashService.php
expect code-with-spec pass '' src/logic/cull.ts "$spec"
expect code-with-trailer pass $'refactor\n\nSpec-Unchanged: pure rename' src/logic/cull.ts
expect empty-trailer fail $'Spec-Unchanged:' src/logic/cull.ts
expect crlf-empty-trailer fail $'Spec-Unchanged:\r\nmore' src/logic/cull.ts
expect quoted-trailer fail $'see `Spec-Unchanged: x`' src/logic/cull.ts
expect tests-only pass '' tests/js/logic/cull.test.ts
expect spec-alone fail '' "$spec"
expect spec-with-tests pass '' "$spec" tests/js/logic/cull.test.ts
expect spec-with-trailer pass 'Spec-Only: wording' "$spec"
expect accepted-spec-alone pass '' docs/dev/specs/grid/GRID-002-later.md
expect deleted-spec-alone fail '' docs/dev/specs/grid/GRID-009-gone.md
expect readme-alone pass '' docs/dev/specs/README.md
expect readme-not-a-spec fail '' docs/dev/specs/README.md src/App.vue

release=release-please--branches--main--components--honeycomb
HEAD_REF=$release expect release-pr-exempt pass '' appinfo/info.xml package.json
HEAD_REF=$release expect release-pr-spec-alone-exempt pass '' "$spec"
HEAD_REF=feat/release-please--branches-- expect other-branch-enforced fail '' src/logic/cull.ts
HEAD_REF=main expect main-branch-enforced fail '' appinfo/info.xml

# A producer still writing when the script exits early must not turn into SIGPIPE (141) under pipefail.
if ! (set -o pipefail; cd "$work" && seq 1 200000 | sed 's|^|docs/plan-|' |
  SPEC_HEAD_REF=$release "$OLDPWD/spec-trailers.sh") >/dev/null 2>&1; then
  echo "FAIL release-pr-large-input: producer got SIGPIPE"
  failed=1
fi

# Marker rule: a new marker names a criterion the change adds or changes (needs a real git repository).
repo=$(mktemp -d)
mkdir -p "$repo/docs/dev/specs/grid" "$repo/tests/js"
(
  cd "$repo" || exit 1
  git init -q -b main && git config user.email t@t && git config user.name t
  printf '### GRID-001.1 – One\nGiven a\n\n### GRID-001.2 – Two\nGiven b\n' >docs/dev/specs/grid/GRID-001-grid.md
  printf '// spec: GRID-001.1\nit(a)\n' >tests/js/a.test.ts
  git add -A && git commit -q -m 'chore: base' && git checkout -q -b feat
)
# marker <name> <want> [message]: runs the script on the repo's feat branch against main.
marker() {
  local name=$1 want=$2 message=${3-} out got
  out=$(cd "$repo" && printf '%s\n' tests/js/a.test.ts | SPEC_MESSAGE=$message SPEC_BASE=main "$here/spec-trailers.sh" 2>&1) && got=pass || got=fail
  [ "$got" = "$want" ] || { echo "FAIL $name: want $want got $got"; failed=1; }
  if [ "$want" = fail ] && ! grep -q 'tests/js/a.test.ts:3: marker GRID-001.2' <<<"$out"; then
    echo "FAIL $name: no file:line in output: $out"; failed=1
  fi
}
commit() { (cd "$repo" && git add -A && git commit -q -m 'test: x'); }
reset() { (cd "$repo" && git reset -q --hard main); }
spec_file=$repo/docs/dev/specs/grid/GRID-001-grid.md

printf '// spec: GRID-001.1\nit(a)\n// spec: GRID-001.2\nit(b)\n' >"$repo/tests/js/a.test.ts"
commit
marker marker-untouched-criterion fail
marker marker-untouched-with-trailer pass $'x\n\nSpec-Unchanged: wording'
printf '### GRID-001.1 – One\nGiven a\n\n### GRID-001.2 – Two\nGiven b changed\n' >"$spec_file"
commit
marker marker-changed-criterion-body pass
reset
printf '// spec: GRID-001.1\nit(a)\n// spec: GRID-001.2\nit(b)\n' >"$repo/tests/js/a.test.ts"
printf '### GRID-001.1 – One\nGiven a\n\n### GRID-001.2 – Two\nGiven b\n\n### GRID-001.3 – New\nGiven c\n' >"$spec_file"
commit
marker marker-other-criterion-changed fail
reset
printf '// spec: GRID-001.1\nit(a)\n// spec: GRID-001.3\nit(b)\n' >"$repo/tests/js/a.test.ts"
printf '### GRID-001.1 – One\nGiven a\n\n### GRID-001.2 – Two\nGiven b\n\n### GRID-001.3 – New\nGiven c\n' >"$spec_file"
commit
marker marker-new-criterion pass
reset
printf 'it(a)\n\n// spec: GRID-001.1\nit(a2)\n' >"$repo/tests/js/a.test.ts"
commit
marker marker-moved pass

exit $failed
