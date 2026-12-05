#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Lints that a pull request comment reruns scripts/check-pr-screenshots.sh and reports on the head (docs/dev/02-workflow.md §2.7).
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

workflow=.github/workflows/screenshots-comment.yml
failed=0
expect() {
  local name=$1 pattern=$2
  grep -qE -- "$pattern" "$workflow" 2>/dev/null || { echo "FAIL $name: $workflow lacks /$pattern/"; failed=1; }
}

expect comment-trigger '^  issue_comment:( #.*)?$'
expect created-and-edited '^    types: \[created, edited\]$'
expect pull-requests-only 'if: github\.event\.issue\.pull_request'
expect same-script 'scripts/check-pr-screenshots\.sh$'
expect head-check-run 'repos/\$GITHUB_REPOSITORY/check-runs'
expect head-sha 'head_sha=\$head_sha'
# The check run must carry the job's name, so it replaces the red result of the pull request run.
name=$(grep -A1 '^  screenshots:$' .github/workflows/pull-request-message.yml | sed -n 's/^    name: //p')
[ -n "$name" ] || { echo "FAIL job-name: no screenshots job in pull-request-message.yml"; failed=1; }
expect same-check-name "name=$name"
exit $failed
