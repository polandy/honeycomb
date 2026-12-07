#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Runs the `Pull request message` checks locally, on a PR number or else the branch's commits (docs/dev/02-workflow.md §2.5).
set -euo pipefail

base=${BASE_REF:-origin/main}
if [ $# -gt 0 ]; then
  title=$(gh pr view "$1" --json title --jq .title)
  body=$(gh pr view "$1" --json body --jq .body)
  files=$(gh pr diff "$1" --name-only)
  head_ref=$(gh pr view "$1" --json headRefName --jq .headRefName)
  export PULL_REQUEST_BODY=$body
  export SCREENSHOT_COMMENTS=$(gh pr view "$1" --json comments --jq '.comments[].body')
else
  subjects=$(git log --no-merges --reverse --format=%s "$base..HEAD")
  title=${subjects%%$'\n'*}
  body=$(git log --no-merges --format=%B "$base..HEAD")
  description=$(git log --no-merges --format=%b "$base..HEAD")
  files=$(git diff --name-only "$base...HEAD")
  head_ref=$(git branch --show-current)
fi
description=${description-$body}

dir=$(dirname "$0")
PULL_REQUEST_TITLE=$title "$dir/check-pr-title.sh"
for check in spec-trailers doc-duty; do
  printf '%s\n' "$files" |
    SPEC_HEAD_REF=$head_ref SPEC_MESSAGE="$title"$'\n\n'"$body" "$dir/$check.sh"
done
SPEC_HEAD_REF=$head_ref PULL_REQUEST_BODY=$description "$dir/check-pr-body.sh"
printf '%s\n' "$files" | SPEC_HEAD_REF=$head_ref "$dir/check-pr-screenshots.sh"
