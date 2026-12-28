#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Test first, judged on the branch's commits (docs/dev/02-workflow.md §2.3).
set -uo pipefail

base=${BASE_REF:-origin/main}
# The script as a commit's tree carries it; older commits predate the bundling rule.
rule=scripts/commit-order.sh

case ${SPEC_HEAD_REF:-$(git branch --show-current)} in release-please--branches--* | dependabot/*) exit 0 ;; esac

commits=$(git log --no-merges --reverse --format=%H "$base..HEAD") || exit 1

failed=0
tests_seen=false
for sha in $commits; do
  code=false tests=false written=false
  while IFS=$'\t' read -r status path renamed; do
    for file in "$path" ${renamed:+"$renamed"}; do
      case $file in
        lib/* | src/* | appinfo/* | templates/* | css/*) code=true ;;
        tests/*) tests=true ;;
      esac
    done
    # A deletion or an unchanged move writes no test.
    case $status in D | R100) ;; *) [[ ${renamed:-$path} != tests/* ]] || written=true ;; esac
  done < <(git diff-tree --no-commit-id --name-status -M -r "$sha")

  if $code && ! $tests_seen; then
    echo "Commit $(git log -1 --format='%h %s' "$sha") changes code before a test commit: commit the failing test first (§2.3)."
    failed=1
  fi
  if $code && $written && [[ $(git log -1 --format=%s "$sha") =~ ^(feat|fix|perf)(\([^\)]*\))?!?: ]] &&
    git cat-file -e "$sha:$rule" 2>/dev/null; then
    echo "Commit $(git log -1 --format='%h %s' "$sha") bundles a test with the code: commit the failing test on its own first (§2.3)."
    failed=1
  fi
  ! $tests || tests_seen=true
done

exit $failed
