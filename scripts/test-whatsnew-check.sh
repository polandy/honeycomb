#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/whatsnew-check.sh: a tree in, pass or a named failure out; the last case judges this repository.
set -uo pipefail
cd "$(dirname "$0")" || exit 1
check="$PWD/whatsnew-check.sh"

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
failed=0

# Writes a tree: manifest version, changelog versions ("1.2.0+" has Features), then the sections of whatsnew.md.
tree() {
  local manifest=$1 releases=$2 release version
  shift 2
  printf '{\n  ".": "%s"\n}\n' "$manifest" >"$work/.release-please-manifest.json"
  {
    echo '# Changelog'
    for release in $releases; do
      version=${release%+}
      printf '\n## [%s](https://example.org) (2026-01-01)\n' "$version"
      if [ "$release" = "$version" ]; then printf '\n### Bug Fixes\n\n* a fix\n'; else printf '\n### Features\n\n* a feature\n'; fi
    done
  } >"$work/CHANGELOG.md"
  {
    printf "# What's new\nlanguages: en\nsince: 0.9.0\n"
    [ $# -eq 0 ] || printf '\n%b\n' "$@"
  } >"$work/whatsnew.md"
}
text() { printf '## %s\\n### en\\n- **%s.** It works. `Edit`' "$1" "${2:-Thing}"; }
silent() { printf '## %s\\nnothing visible: internals' "$1"; }

# name, pass or fail, a text the failure must hold, then the arguments of the check.
expect() {
  local name=$1 want=$2 names=$3 out got part
  shift 3
  if out=$(WHATSNEW_ROOT=$work "$check" "$@" 2>&1); then got=pass; else got=fail; fi
  [ "$got" = "$want" ] || { echo "FAIL $name: want $want got $got: $out"; failed=1; return; }
  [ "$want" = pass ] && return
  for part in "$names" whatsnew; do
    case $out in *"$part"*) ;; *) echo "FAIL $name: output lacks '$part': $out"; failed=1 ;; esac
  done
}

# R1: grammar, languages, number and length of points.
tree 0.9.0 0.9.0+ "$(text 0.9.0)"
expect r1-clean pass ''
tree 0.9.0 0.9.0 '## 0.9.0\n### en\n- **Thing.** No place.'
expect r1-grammar fail '0.9.0'
tree 0.9.0 0.9.0 '## 0.9.0\n### de\n- **Ding.** Geht. `Edit`'
expect r1-language fail '0.9.0'
rm "$work/whatsnew.md"
expect r1-no-file fail '0.9.0'
# Twenty released sections, 0.29.0 down to 0.10.0, then a twenty-first.
sections=() releases=
for i in $(seq 29 -1 10); do sections+=("$(silent "0.$i.0")") releases+=" 0.$i.0"; done
tree 0.29.0 "$releases 0.9.0" "${sections[@]}"
expect r1-twenty-sections pass ''
tree 0.29.0 "$releases 0.9.0" "${sections[@]}" "$(silent 0.9.0)"
expect r1-twenty-one-sections fail '0.29.0'

# R2: newest first, one pending section at most.
tree 0.10.0 '0.10.0 0.9.0' "$(text 0.10.0)" "$(text 0.9.0)"
expect r2-descending pass ''
tree 0.10.0 '0.10.0 0.9.0' "$(text 0.9.0)" "$(text 0.10.0)"
expect r2-ascending fail '0.10.0'
tree 0.10.0 0.10.0 "$(text 0.10.0)" "$(text 0.10.0)"
expect r2-twice fail '0.10.0'
tree 0.10.0 0.10.0 "$(text 0.11.0)" "$(text 0.10.0)"
expect r2-one-pending pass ''
tree 0.10.0 0.10.0 "$(text 0.12.0)" "$(text 0.11.0)"
expect r2-two-pending fail '0.11.0'

# R3: a released section names a released version.
tree 0.11.0 '0.11.0 0.9.0' "$(text 0.11.0)" "$(text 0.10.1)"
expect r3-unknown-version fail '0.10.1'
tree 0.11.0 '0.11.0 0.9.0' "$(text 0.12.0)" "$(text 0.11.0)"
expect r3-pending-unknown-is-fine pass ''

# R4: a release with Features has a section.
tree 0.10.0 '0.10.0+ 0.9.0' "$(text 0.9.0)"
expect r4-missing fail '0.10.0'
tree 0.10.0 '0.10.0+ 0.9.0' "$(text 0.11.0)"
expect r4-wrong-pending-heading fail '0.10.0'
tree 0.10.0 '0.10.0+' "$(silent 0.10.0)"
expect r4-nothing-visible pass ''
tree 0.10.1 '0.10.1 0.10.0+' "$(text 0.10.0)"
expect r4-only-fixes pass ''
tree 0.8.0 '0.8.0+'
expect r4-before-since pass ''
tree 0.9.1 '0.9.1 0.9.0'
expect only-fixes-without-section pass ''

# R5: what was released is frozen against the base.
commit() { git -C "$work" -c user.name=t -c user.email=t@example.org -c commit.gpgsign=false commit -qm "chore: $1" --allow-empty; }
repo() {
  find "$work" -mindepth 1 -delete
  git -C "$work" init -q
  tree "$@"
  git -C "$work" add -A
  commit base
  git -C "$work" tag -f base >/dev/null
}
repo 0.10.0 '0.10.0 0.9.0' "$(text 0.11.0)" "$(text 0.10.0)" "$(text 0.9.0)"
base() { tree 0.10.0 '0.10.0 0.9.0' "$@"; }
expect r5-unchanged pass '' --base base
base "$(text 0.11.0 Other)" "$(text 0.10.0)" "$(text 0.9.0)"
expect r5-pending-changed pass '' --base base
base "$(text 0.10.0)" "$(text 0.9.0)"
expect r5-pending-removed pass '' --base base
base "$(text 0.10.0)"
expect r5-oldest-removed pass '' --base base
base "$(text 0.10.0 Other)" "$(text 0.9.0)"
expect r5-released-changed fail '0.10.0' --base base
base "$(text 0.9.0)"
expect r5-newest-removed fail '0.10.0' --base base
base "$(text 0.11.0)"
expect r5-all-removed fail '0.10.0' --base base
tree 0.10.0 '0.10.0 0.9.0 0.8.0' "$(text 0.10.0)" "$(text 0.9.0)" "$(text 0.8.0)"
expect r5-released-added fail '0.8.0' --base base
tree 0.11.0 '0.11.0+ 0.10.0 0.9.0' "$(text 0.11.0)" "$(text 0.10.0)" "$(text 0.9.0)"
expect r5-release-tree-only-pending pass '' --base base
expect r5-unknown-base fail 'nowhere' --base nowhere
find "$work" -mindepth 1 -delete
git -C "$work" init -q
commit empty
tree 0.9.0 0.9.0 "$(text 0.9.0)"
expect r5-base-without-file pass '' --base HEAD
expect unknown-argument fail 'usage' --bogus

# This repository passes; CI runs it here, through scripts/gate-tests.sh.
"$check" || { echo "FAIL this repository"; failed=1; }
exit $failed
