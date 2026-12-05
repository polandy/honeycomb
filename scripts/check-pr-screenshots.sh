#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails when the changed paths on stdin touch the UI and no comment in SCREENSHOT_COMMENTS opens with `## Screenshots` (docs/dev/02-workflow.md §2.7).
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

if [ -z "${SCREENSHOT_COMMENTS+x}" ]; then
  echo "UI paths changed: once the PR exists, add a '## Screenshots' comment (§2.7)."
  exit 0
fi
if ! grep -qE '^## Screenshots' <<<"${SCREENSHOT_COMMENTS//$'\r'/}"; then
  echo "UI paths changed but no comment starts with '## Screenshots'."
  echo "Add 2-3 PNGs cropped to the change as a '## Screenshots' comment (docs/dev/02-workflow.md §2.7)."
  exit 1
fi
