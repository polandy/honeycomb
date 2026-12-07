#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails when the changed paths on stdin touch the UI and neither the description (PULL_REQUEST_BODY) nor a comment (SCREENSHOT_COMMENTS, else PR's via gh) has a `## Screenshots` section with an image (docs/dev/02-workflow.md §2.7).
set -uo pipefail

# Stdin is drained first so the producer is not killed by SIGPIPE.
case ${SPEC_HEAD_REF-} in release-please--branches--* | dependabot/*) cat >/dev/null; exit 0 ;; esac

ui=false
while IFS= read -r path; do
  case $path in
    tests/*) ;;
    *.vue | *.css | *.scss | templates/* | css/*) ui=true ;;
  esac
done
$ui || exit 0

# The lines of every `## Screenshots` section: up to the next heading, so an image elsewhere does not count.
sections() {
  awk '/^## Screenshots/ { on = 1; next } /^#/ { on = 0 } on' <<<"${1//$'\r'/}"
}
has_image() { sections "$1" | grep -qE '!\[|<img[ >]'; }

if [ -z "${SCREENSHOT_COMMENTS+x}" ] && [ -n "${PR-}" ]; then
  SCREENSHOT_COMMENTS=$(gh api --paginate "repos/$GITHUB_REPOSITORY/issues/$PR/comments" --jq '.[].body') || {
    echo "UI paths changed but could not list the comments of pull request $PR."
    exit 2
  }
fi
if [ -z "${SCREENSHOT_COMMENTS+x}" ] && [ -z "${PULL_REQUEST_BODY+x}" ]; then
  echo "UI paths changed: put a '## Screenshots' section with an image into the PR description (§2.7)."
  exit 0
fi
if has_image "${PULL_REQUEST_BODY-}" || has_image "${SCREENSHOT_COMMENTS-}"; then
  exit 0
fi
echo "UI paths changed but no '## Screenshots' section with an image in the description or a comment."
echo "Add 2-3 PNGs cropped to the change under '## Screenshots' in the PR description (docs/dev/02-workflow.md §2.7)."
exit 1
