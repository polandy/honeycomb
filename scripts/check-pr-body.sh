#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Checks that PULL_REQUEST_BODY is commit body text: what and why, no tool trailers, no images (docs/dev/02-workflow.md §2.5).
set -uo pipefail

# Release and dependency pull requests carry generated descriptions.
case ${SPEC_HEAD_REF-} in release-please--branches--* | dependabot/*) exit 0 ;; esac
body=${PULL_REQUEST_BODY-}
body=${body//$'\r'/}

failed=0
prose=$(grep -vE '^(Spec-Unchanged|Spec-Only):|^[[:space:]]*$' <<<"$body")
if [ -z "$prose" ]; then
  echo "The description is empty: say what changed and why (trailers alone do not count)."
  failed=1
fi
if grep -qiE '^(co-authored-by:|(🤖 *)?generated with)' <<<"$body"; then
  echo "The description has a Co-Authored-By or 'Generated with' line; remove it."
  failed=1
fi
if grep -qiE '^#+ *screenshots|!\[' <<<"$body"; then
  echo "The description has screenshots; they go into a '## Screenshots' comment (§2.7)."
  failed=1
fi
exit $failed
