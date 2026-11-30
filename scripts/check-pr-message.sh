#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Runs the checks of the `Pull request message` workflow locally (docs/dev/02-workflow.md §2.5).
# No argument: the branch's first commit subject stands in for the title and its commit messages for
# the description. With a pull request number: that pull request's real title and description.
set -euo pipefail

base=${BASE_REF:-origin/main}
if [ $# -gt 0 ]; then
  title=$(gh pr view "$1" --json title --jq .title)
  body=$(gh pr view "$1" --json body --jq .body)
  files=$(gh pr diff "$1" --name-only)
  head_ref=$(gh pr view "$1" --json headRefName --jq .headRefName)
else
  subjects=$(git log --no-merges --reverse --format=%s "$base..HEAD")
  title=${subjects%%$'\n'*}
  body=$(git log --no-merges --format=%B "$base..HEAD")
  files=$(git diff --name-only "$base...HEAD")
  head_ref=$(git branch --show-current)
fi

dir=$(dirname "$0")
PULL_REQUEST_TITLE=$title "$dir/check-pr-title.sh"
printf '%s\n' "$files" |
  SPEC_HEAD_REF=$head_ref SPEC_MESSAGE="$title"$'\n\n'"$body" "$dir/spec-trailers.sh"
