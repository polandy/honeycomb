#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/pre-push-check.sh: a throwaway repository per case, pass or fail out.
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
  git_ commit -q --allow-empty -m "$subject" -m 'Why: a fixture.'
}
fresh() {
  [ -z "$work" ] || rm -rf "${work:?}"
  work=$(mktemp -d)
  git_ init -q -b main
  cp "$repo/.markdownlint-cli2.jsonc" "$work/"
  echo 'lib/Service/Trash/* -> docs/user/deleting.md' >"$work/map"
  commit 'chore: base' README.md docs/user/deleting.md
  git_ update-ref refs/remotes/origin/main HEAD
  git_ checkout -q -b topic
}
export DOC_DUTY_MAP=map
# $1 name, $2 want, then the arguments of the script.
expect() {
  local name=$1 want=$2 got
  shift 2
  if (cd "$work" && "$repo/scripts/pre-push-check.sh" "$@") >"$work/out" 2>&1; then got=pass; else got=fail; fi
  if [ "$got" != "$want" ]; then
    echo "FAIL $name: want $want got $got"
    cat "$work/out"
    failed=1
  fi
}

fresh
commit 'test(grid): cover the thing' tests/js/a.test.ts
commit 'feat(grid): the thing' src/a.ts docs/user/a.md
expect 'clean branch' pass

fresh
commit 'feat(grid): the thing' tests/js/a.test.ts
expect 'bad title as argument' fail 'Add a thing'
expect 'good title as argument' pass 'feat(grid): the thing'

fresh
commit 'Add a thing' tests/js/a.test.ts
expect 'bad first commit subject' fail

fresh
commit 'feat(grid): the thing' src/a.ts docs/user/a.md
commit 'test(grid): cover the thing' tests/js/a.test.ts
expect 'code before the test commit' fail

fresh
commit 'feat(grid): the thing and its test' src/a.ts tests/js/a.test.ts docs/user/a.md
expect 'code and test in one commit' fail

fresh
commit 'test(grid): cover the thing' tests/js/a.test.ts
commit 'feat(grid): the thing' src/a.ts
expect 'code without docs' fail
git_ commit -q --amend -m 'feat(grid): the thing' -m 'Docs-Unchanged: docs/user/a.md internal'
expect 'code with Docs-Unchanged' pass

fresh
printf '# Title\n\n%s\n' "$(printf 'word %.0s' {1..30})" >"$work/long.md"
git_ add long.md
git_ commit -q -m 'docs: a long line' -m 'Why: a fixture.'
expect 'MD013 violation' fail
mapped() {
  fresh
  commit 'test(trash): cover the thing' tests/unit/ATest.php
  commit 'feat(trash): the thing' lib/Service/Trash/A.php "$@"
}

mapped docs/user/a.md
expect 'mapped code without its document' fail
if ! grep -qF 'docs/user/deleting.md did not' "$work/out"; then
  echo 'FAIL mapped code without its document: the output does not name the document'
  cat "$work/out"
  failed=1
fi
if ! grep -qF "'Docs-Unchanged:' line to a commit body" "$work/out"; then
  echo 'FAIL mapped code without its document: the output does not name a commit body'
  cat "$work/out"
  failed=1
fi

mapped docs/user/deleting.md
expect 'mapped code with its document changed' pass

mapped docs/user/a.md
git_ commit -q --allow-empty -m 'chore: excuse' -m 'Docs-Unchanged: docs/user/deleting.md internal'
expect 'mapped code with a Docs-Unchanged line in a commit body' pass

fresh
commit 'test(grid): cover the thing' tests/js/a.test.ts
commit 'feat(grid): the thing' src/a.ts docs/user/a.md
expect 'unmapped code' pass

# A long file list must not read as one without code.
fresh
commit 'test(grid): cover the thing' tests/js/a.test.ts
long=src/$(printf 'a%.0s' {1..100})
mkdir -p "$work/src"
for n in $(seq 3000); do : >"$work/$long$n.ts"; done
git_ add src
git_ commit -q -m 'feat(grid): the thing' -m 'Why: a fixture.'
expect 'long code list without docs' fail

fresh
commit 'docs: a page' docs/user/a.md
expect 'docs-only branch' pass

# A push to an open UI pull request starts the screenshots check, so the images must be there first.
stub=$(mktemp -d)
trap 'cleanup; rm -rf "${stub:?}"' EXIT
cat >"$stub/gh" <<'STUB'
#!/usr/bin/env bash
[ -z "${GH_FAILS-}" ] || exit 1
case "$*" in
  'pr list '*) printf '%s\n' "${GH_PR-}" ;;
  *'--json body '*) printf '%s\n' "${GH_BODY-}" ;;
  *'--json comments '*) printf '%s\n' "${GH_COMMENTS-}" ;;
  *) exit 1 ;;
esac
STUB
printf '#!/usr/bin/env bash\nprintf "200 image/png"\n' >"$stub/curl"
chmod +x "$stub/gh" "$stub/curl"
export PATH="$stub:$PATH"
shot=$'## Screenshots\n![a](https://example.org/a.png)'
ui() {
  fresh
  commit 'test(grid): cover the thing' tests/js/a.test.ts
  commit 'feat(grid): the thing' src/a.vue docs/user/a.md
}
pushed() { git_ update-ref refs/remotes/origin/topic HEAD; }

ui
GH_FAILS=1 expect 'UI branch never pushed asks no one' pass

ui
pushed
GH_PR='' expect 'pushed UI branch without a pull request' pass
GH_PR=7 expect 'open UI pull request without screenshots' fail
if ! grep -qF "no '## Screenshots' section" "$work/out"; then
  echo 'FAIL open UI pull request without screenshots: the output does not say what is missing'
  cat "$work/out"
  failed=1
fi
GH_PR=7 GH_BODY=$shot expect 'open UI pull request with screenshots in the description' pass
GH_PR=7 GH_COMMENTS=$shot expect 'open UI pull request with screenshots in a comment' pass
GH_FAILS=1 expect 'pushed UI branch and the pull request cannot be read' fail
GH_FAILS=1 PRE_PUSH_SCREENSHOTS=skip expect 'the Stop hook leaves the screenshots to CI' pass
GH_PR=7 PRE_PUSH_SCREENSHOTS=skip expect 'a bad title stays red without the screenshots' fail 'Add a thing'

fresh
commit 'test(grid): cover the thing' tests/js/a.test.ts
commit 'feat(grid): the thing' src/a.ts docs/user/a.md
pushed
GH_FAILS=1 expect 'pushed branch without UI asks no one' pass

exit $failed
