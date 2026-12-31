#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Tells whether a checkout changed what is locked since commit $1; started from that commit, never as the checkout's own file (docs/dev/02-workflow.md §2.4).
# Ends with PASS lock <id of HEAD> (exit 0), FAIL lock (1) or UNKNOWN lock: <why> (2).
set -uo pipefail
unset "${!GIT_@}"
export LC_ALL=C GIT_NO_REPLACE_OBJECTS=1

unknown() { echo "UNKNOWN lock: $1"; exit 2; }

[ $# -eq 1 ] || unknown "usage: lock.sh <full commit id>"
commit=$1
[[ $commit =~ ^[0-9a-f]{40}$ ]] && [ "$(git cat-file -t "$commit" 2>/dev/null)" = commit ] || unknown "$commit is no full commit id of this repository"
[ -e .git ] || unknown "run it in the root of the checkout"
attributes=$(git rev-parse --git-path info/attributes) && [ ! -s "$attributes" ] || unknown "$attributes can hide a change, empty it"

# What a worker may change; everything else is locked, so a configuration file nobody thought of is too.
EDITABLE='^(src/.+\.(ts|vue|css)|(lib|templates)/.+\.php|appinfo/info\.xml|docs/.+\.(md|png)|docs/dev/mockup/.+\.(html|css|js)|(TODO|README|whatsnew)\.md)$'
ADDABLE='^tests/(.+\.(ts|php)|fixtures/.+)$'
# Configuration, or a file that acts on others unasked, wherever it lies.
LOCKED='(^|/)(\.[^/]*|__mocks__|[^/]+\.d\.ts)(/|$)|^docs/dev/(lint-rules|04-glossary)\.md$'
CODE='\.(ts|vue|php)$'
# Perl expressions, matched over line breaks; case counts only for the JavaScript skip markers, whose words prose uses too.
UNUSED='(Possibly)?Unused\w*'
SUPPRESSION='eslint-disable|/\*\s*eslint\s|@ts-(ignore|expect-error|nocheck)|@vue-(ignore|expect-error|nocheck|skip)|//\s*cast:'
SUPPRESSION+='|\b(v8|c8|istanbul)\s+ignore|node:coverage\s+(ignore|disable)|Stryker\s+disable|@infection-ignore-all|codeCoverageIgnore|@php-cs-fixer-ignore'
SUPPRESSION+="|@psalm-ignore-|@psalm-suppress\s++(?!$UNUSED(\s*,\s*$UNUSED)*(?!\s*,|\w))"
SKIP='(?-i:\b(it|test|describe|suite)\b(\s*\.\s*\w+)*?\s*(\.\s*|\[\s*["'\''`])(skip|only|todo|fixme|fails?|skipIf|runIf)\b(?![ \t]+\w)'
SKIP+='|\b(testInfo|info\(\)|context|ctx|t)\s*\.\s*(skip|fixme|fail)\b|(?<![.\w])skip\(|\b(skip|only|todo)\s*:\s*true\b)'
# Playwright's retries, not a type or prose; then the options after a test's title. Anything but a plain false or 0 counts.
SKIP+='|(?-i:([{,\n]|\*/)\s*["'\''`]?retries["'\''`]?\s*:\s*+(?!(false|0|number|string)\b)|\bconfigure\(\s*\{[^{}]*\bretries\s*[,}])'
SKIP+='|(?-i:["'\''`]\s*,\s*(?>/\*(?s:.*?)\*/\s*|//[^\n]*\s*)*+\{([^{}]*(,|\n|\*/))?\s*["'\''`]?(skip|only|todo|fails|retry)["'\''`]?\s*+(:\s*+(?!(false|0)\b)|[,}]))'
SKIP+='|markTest(Skipped|Incomplete)|expectNotToPerformAssertions|#\[[^\]]*\b(Requires|DoesNotPerformAssertions)'

scratch=$(mktemp -d) && mkdir "$scratch/objects" || unknown "no temporary folder"
trap 'rm -rf "${scratch:?}"' EXIT
objects=$(git rev-parse --path-format=absolute --git-path objects) && index=$(git rev-parse --path-format=absolute --git-path index) || unknown "cannot read the repository"
export GIT_OBJECT_DIRECTORY=$scratch/objects GIT_ALTERNATE_OBJECT_DIRECTORIES=$objects
no_attributes=$(git hash-object -t tree /dev/null) || unknown "cannot read the repository"
# No hook, filter or setting of the clone decides what counts as changed.
git=(git --work-tree="$PWD" --attr-source="$no_attributes" -c core.hooksPath=/dev/null -c core.fsmonitor=false -c core.attributesFile=/dev/null
  -c core.autocrlf=false -c core.fileMode=true -c core.symlinks=true -c core.ignoreCase=false -c core.sparseCheckout=false -c core.splitIndex=false)

head=$(git rev-parse --verify -q 'HEAD^{commit}') || unknown "HEAD is no commit"

failed=false
red() { printf '%s: %q: %s\n' "$@"; failed=true; } # state, path, why

# Prints the working tree as a tree object; it starts from the commit, so flags in the checkout's index hide nothing.
working_tree() (
  export GIT_INDEX_FILE=$scratch/index
  git show "$commit:.gitignore" >"$scratch/ignore" && "${git[@]}" read-tree "$commit" || exit 1
  # Git only warns about a folder it cannot read and a nested repository it skips.
  { "${git[@]}" add -u && "${git[@]}" ls-files -o -z --exclude-from="$scratch/ignore" >"$scratch/new" && "${git[@]}" update-index --add -z --stdin <"$scratch/new"; } 2>"$scratch/errors" \
    && [ ! -s "$scratch/errors" ] && "${git[@]}" write-tree
)

# Prints the index as a tree object, from a copy, as write-tree can write to it.
index_tree() { cp "$index" "$scratch/copy" && GIT_INDEX_FILE=$scratch/copy "${git[@]}" write-tree; }

# Reports the first match of expression $3 in the added lines of file $2.
refuse() { # state, path, expression, why
  grep -Pzio -m1 -e "$3" "$scratch/added" >"$scratch/match"
  case $? in
    0) red "$1" "$2" "$4: $(tr '\0\n' '  ' <"$scratch/match" | cut -c1-80)" ;;
    1) ;;
    *) unknown "cannot search $2" ;;
  esac
}

# Whether the suppressions of tree $1 hold no count above the commit's.
baseline_shrinks() {
  git show "$commit:eslint-suppressions.json" >"$scratch/old.json" && git show "$1:eslint-suppressions.json" >"$scratch/new.json" \
    && jq -en --slurpfile old "$scratch/old.json" --slurpfile new "$scratch/new.json" '($new | length) == 1 and ($new[0] | type) == "object"
      and ([$new[0] | to_entries[] | .key as $file | .value | to_entries[] | .key as $rule | .value.count
        | type == "number" and . >= 0 and . <= ($old[0][$file][$rule].count // 0)] | all)' >"$scratch/match" 2>&1
}

# Compares tree $2, called $1, with the commit.
judge() {
  local state=$1 tree=$2 meta path mode status
  "${git[@]}" diff-tree -r -z --raw --no-renames "$commit" "$tree" >"$scratch/changes" || unknown "cannot compare the $state"
  while IFS= read -r -d '' meta && IFS= read -r -d '' path; do
    read -r _ mode _ _ status <<<"$meta"
    if [ "$path $status" = 'eslint-suppressions.json M' ]; then
      baseline_shrinks "$tree" || red "$state" "$path" "may only shrink"
      continue
    fi
    if [[ $path =~ $LOCKED ]] || ! { [[ $path =~ $EDITABLE ]] || [[ $status = A && $path =~ $ADDABLE ]]; }; then
      red "$state" "$path" "locked ($status)"
      continue
    fi
    case $mode in 100644 | 100755 | 000000) ;; *) red "$state" "$path" "a link or a nested repository"; continue ;; esac
    [[ $path =~ $CODE && $path != docs/* && $status != D ]] || continue
    "${git[@]}" diff-tree -r -p -U0 --text --no-renames --no-ext-diff --no-textconv "$commit" "$tree" -- ":(literal)$path" >"$scratch/patch" \
      && sed -n '1,/^@@/d; s/^+//p' "$scratch/patch" >"$scratch/added" || unknown "cannot compare $path"
    refuse "$state" "$path" "$SUPPRESSION" "new suppression"
    [[ $path != tests/* ]] || refuse "$state" "$path" "$SKIP" "skip marker"
  done <"$scratch/changes"
}

tree=$(working_tree) || unknown "cannot read the working tree"
judge "working tree" "$tree"
tree=$(index_tree) || unknown "cannot read the index"
judge index "$tree"
judge HEAD "$head^{tree}"

if $failed; then echo "FAIL lock"; exit 1; fi
echo "PASS lock $head"
