#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/commit-order.sh: a throwaway repository per case, pass or fail out.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
repo=$PWD

failed=0
work=
cleanup() { [ -z "$work" ] || rm -rf "${work:?}"; }
trap cleanup EXIT

git_() { git -C "$work" -c user.name=t -c user.email=t@t "$@"; }
commit() {
  local subject=$1
  shift
  for path in "$@"; do
    mkdir -p "$work/$(dirname "$path")"
    echo "$subject" >>"$work/$path"
    git_ add "$path"
  done
  git_ commit -q --allow-empty -m "$subject"
}
# $1 names a file the base carries; "none" is a branch from before the rule.
fresh() {
  [ -z "$work" ] || rm -rf "${work:?}"
  work=$(mktemp -d)
  git_ init -q -b main
  local rule=${1-scripts/commit-order.sh}
  [ "$rule" = none ] && rule=README.md
  commit 'chore: base' "$rule" tests/js/old.test.ts
  git_ update-ref refs/remotes/origin/main HEAD
  git_ checkout -q -b topic
}
# $1 name, $2 want, $3 text the output must carry.
expect() {
  local name=$1 want=$2 text=${3-} got
  if (cd "$work" && "$repo/scripts/commit-order.sh") >"$work/out" 2>&1; then got=pass; else got=fail; fi
  if [ "$got" != "$want" ] || [[ $(<"$work/out") != *"$text"* ]]; then
    echo "FAIL $name: want $want '$text' got $got"
    cat "$work/out"
    failed=1
  fi
}

fresh
expect 'no commits' pass

fresh
commit 'test(grid): cover the thing' tests/js/a.test.ts
commit 'feat(grid): the thing' src/a.ts
commit 'feat(grid): more of the thing' src/b.ts
expect 'test commit first' pass

fresh
commit 'feat(grid): the thing' src/a.ts
commit 'test(grid): cover the thing' tests/js/a.test.ts
expect 'code before the test commit' fail 'changes code before a test commit'

fresh
commit 'docs: a page' docs/a.md
mkdir -p "$work/docs/foo tests"
git_ mv docs/a.md "docs/foo tests/b.md"
commit 'docs: move the page'
commit 'feat(grid): the thing' src/a.ts
commit 'test(grid): cover the thing' tests/js/a.test.ts
expect 'a rename to a path with a space is no test commit' fail 'changes code before a test commit'

for root in lib src appinfo templates css; do
  fresh
  commit 'feat: the thing' "$root/a"
  expect "$root without a test" fail 'changes code before a test commit'
done

for subject in 'feat(grid): x' 'fix: x' 'perf(grid)!: x'; do
  fresh
  commit 'test(grid): cover the thing' tests/js/a.test.ts
  commit "$subject" src/a.ts tests/js/b.test.ts
  expect "new test inside '$subject'" fail 'bundles a test with the code'
  fresh
  commit 'test(grid): cover the thing' tests/js/a.test.ts
  commit "$subject" src/a.ts tests/js/old.test.ts
  expect "changed test inside '$subject'" fail 'bundles a test with the code'
done

fresh
commit 'test(grid): cover the thing' tests/js/a.test.ts
commit 'refactor(grid): rename the thing' src/a.ts tests/js/old.test.ts
expect 'a refactor carries its tests' pass

fresh
commit 'test(grid): cover the thing' tests/js/a.test.ts
git_ rm -q tests/js/old.test.ts
commit 'feat(grid): drop the old thing' src/a.ts
expect 'a deleted test goes with its code' pass

fresh
commit 'test(grid): cover the thing' tests/js/a.test.ts
git_ mv tests/js/old.test.ts tests/js/moved.test.ts
commit 'fix(grid): move the thing' src/a.ts
expect 'a moved, unchanged test' pass

fresh none
commit 'test(grid): cover the thing' tests/js/a.test.ts
commit 'fix(grid): the old way' src/a.ts tests/js/b.test.ts
expect 'bundled before the rule reached the branch' pass
commit 'chore: merge the rule' scripts/commit-order.sh
commit 'fix(grid): again' src/a.ts tests/js/b.test.ts
expect 'bundled after the rule reached the branch' fail 'fix(grid): again'

fresh
commit 'feat(grid): the thing' src/a.ts
git_ checkout -q -b dependabot/npm/x
expect 'dependabot is exempt' pass
if ! (cd "$work" && git_ checkout -q --detach && SPEC_HEAD_REF=release-please--branches--main "$repo/scripts/commit-order.sh"); then
  echo 'FAIL release-please by head ref: want pass'
  failed=1
fi
expect 'detached head without a head ref is judged' fail 'changes code before a test commit'

fresh
git_ update-ref -d refs/remotes/origin/main
expect 'missing base' fail 'origin/main'

if ! grep -qF 'run: scripts/commit-order.sh' .github/workflows/ci.yml; then
  echo 'FAIL ci.yml does not run scripts/commit-order.sh'
  failed=1
fi

exit $failed
