#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Reports a nightly CI run in one GitHub issue: opens or comments when the CI gate did not succeed, closes it when it did.
# Usage: nightly-issue.sh <event> <gate result>; env GH_REPO, RUN_ID, RUN_URL, COMMIT_SHA (docs/dev/02-workflow.md §2.6).
set -euo pipefail

TITLE="Nightly CI run failed"
LABEL="nightly-red"
event=${1:?} gate=${2:?}

[ "$event" = schedule ] || exit 0

open=$(gh issue list --state open --label "$LABEL" --json number,title |
  jq -r --arg title "$TITLE" '[.[] | select(.title == $title)] | first | .number // empty')

if [ "$gate" = success ]; then
  [ -n "$open" ] || exit 0
  gh issue comment "$open" --body "The nightly run is green again: ${RUN_URL:?} on commit ${COMMIT_SHA:?}."
  gh issue close "$open"
  exit 0
fi

jobs=$(gh api --paginate "repos/${GH_REPO:?}/actions/runs/${RUN_ID:?}/jobs?per_page=100" |
  jq -r '.jobs[] | select(.conclusion == "failure" or .conclusion == "cancelled" or .conclusion == "timed_out") | "- \(.name)"')
body="The nightly CI run did not pass (CI gate: $gate).

Run: ${RUN_URL:?}
Commit: ${COMMIT_SHA:?}

Failed or cancelled jobs:
${jobs:-none listed}"

if [ -n "$open" ]; then
  gh issue comment "$open" --body "$body"
else
  gh label create "$LABEL" --force --color B60205 --description "The nightly CI run did not pass"
  gh issue create --title "$TITLE" --label "$LABEL" --body "$body"
fi
