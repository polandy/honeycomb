#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Checks that PULL_REQUEST_BODY is commit body text: what and why, no tool trailers (docs/dev/02-workflow.md §2.5).
set -uo pipefail

# Release and dependency pull requests carry generated descriptions.
case ${SPEC_HEAD_REF-} in release-please--branches--* | dependabot/*) exit 0 ;; esac
body=${PULL_REQUEST_BODY-}
body=${body//$'\r'/}

failed=0
prose=$(grep -vE '^(Spec-Unchanged|Spec-Only|Whats-New):|^[[:space:]]*$' <<<"$body")
if [ -z "$prose" ]; then
  echo "The description is empty: say what changed and why (trailers alone do not count)."
  failed=1
fi
if grep -qiE '^(co-authored-by:|(🤖 *)?generated with)' <<<"$body"; then
  echo "The description has a Co-Authored-By or 'Generated with' line; remove it."
  failed=1
fi

# Whats-New (spec APP-007): a feat PR changes whatsnew.md or says why not; a changed whatsnew.md is checked.
event_title=
# The CI event speaks only for its own checkout; fixture repositories inherit its variables.
if [ -n "${GITHUB_EVENT_PATH-}" ] && [ "$(git rev-parse HEAD 2>/dev/null)" = "${GITHUB_SHA-}" ]; then
  event_title=$(jq -r '.pull_request.title // empty' "$GITHUB_EVENT_PATH" 2>/dev/null)
fi
base=${BASE_REF:-origin/main}
# A head named by the caller but not checked out has no local title or files; CI judges it.
local_head=true
[ -z "${SPEC_HEAD_REF-}" ] || [ "$SPEC_HEAD_REF" = "$(git branch --show-current 2>/dev/null)" ] || local_head=false

if [ -n "${PULL_REQUEST_TITLE+set}" ]; then
  title=$PULL_REQUEST_TITLE
elif [ -n "$event_title" ]; then
  title=$event_title
elif $local_head; then
  title=$(git log --no-merges --reverse --format=%s "$base..HEAD" 2>/dev/null | head -n 1)
else
  title=
fi

if [ -n "${PULL_REQUEST_FILES+set}" ]; then
  files=$PULL_REQUEST_FILES
elif [ -n "$event_title" ]; then
  # CI checks out the merge commit alone; its first parent is the base.
  base=$GITHUB_SHA^1
  git rev-parse -q --verify "$base" >/dev/null || git fetch -q --no-tags --depth=2 origin "$GITHUB_SHA"
  if ! files=$(git diff --name-only "$base" "$GITHUB_SHA"); then
    echo "Cannot list the changed files of this pull request, so the Whats-New rule cannot be judged."
    exit 1
  fi
elif $local_head; then
  files=$(git diff --name-only "$base...HEAD" 2>/dev/null)
else
  files=
fi

if grep -qx whatsnew.md <<<"$files"; then
  "${WHATSNEW_CHECK:-$(dirname "$0")/whatsnew-check.sh}" --base "$base" || failed=1
elif [ -f "$(git rev-parse --show-toplevel 2>/dev/null)/whatsnew.md" ] && [[ $title =~ ^feat(\([^\)]*\))?!?: ]] && ! grep -qE '^Whats-New: none \(.*[^[:space:]].*\)$' <<<"$body"; then
  echo "A feat changes whatsnew.md (skill whatsnew: /whatsnew feature) or says \"Whats-New: none (<reason>)\" in the description."
  failed=1
fi
exit $failed
