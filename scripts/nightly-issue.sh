#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Reports a nightly run in one GitHub issue: opens or comments while it is red, closes it once it is green.
# Usage: nightly-issue.sh <event> <gate result> (CI gate and full set) | <event> --mutation-report (every "Mutation report" job); env GH_REPO, RUN_ID, RUN_URL, COMMIT_SHA (docs/dev/02-workflow.md §2.6).
set -euo pipefail

LABEL="nightly-red"
event=${1:?} gate=${2:?}
TITLE="Nightly CI run failed"
[ "$gate" != --mutation-report ] || TITLE="Nightly mutation report failed"

[ "$event" = schedule ] || exit 0

open=$(gh issue list --state open --label "$LABEL" --json number,title |
  jq -r --arg title "$TITLE" '[.[] | select(.title == $title)] | first | .number // empty')

run_jobs=$(gh api --paginate "repos/${GH_REPO:?}/actions/runs/${RUN_ID:?}/jobs?per_page=100" | jq -s '[.[].jobs[]]')

# A check the run does not report is "missing", which is not green.
conclusion() { jq -r --arg name "$1" 'first(.[] | select(.name == $name) | .conclusion // empty) // "missing"' <<<"$run_jobs"; }
listed=$run_jobs
if [ "$gate" = --mutation-report ]; then
  # These jobs may fail without failing the run, so only the run's job list shows it.
  listed=$(jq '[.[] | select(.name | startswith("Mutation report"))]' <<<"$run_jobs")
  is_green=$(jq 'length > 0 and all(.conclusion == "success")' <<<"$listed")
  summary="The nightly mutation report did not get through."
else
  ci_gate=$(conclusion "CI gate")
  full_set=$(conclusion "full set")
  is_green=false
  [ "$gate" != success ] || [ "$ci_gate" != success ] || [ "$full_set" != success ] || is_green=true
  summary="The nightly CI run did not pass (CI gate: $ci_gate, full set: $full_set)."
fi

if [ "$is_green" = true ]; then
  [ -n "$open" ] || exit 0
  gh issue comment "$open" --body "The nightly run is green again: ${RUN_URL:?} on commit ${COMMIT_SHA:?}."
  gh issue close "$open"
  exit 0
fi

jobs=$(jq -r '.[] | select(.conclusion == "failure" or .conclusion == "cancelled" or .conclusion == "timed_out") | "- \(.name)"' <<<"$listed")
body="$summary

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
