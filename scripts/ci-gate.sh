#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# CI gate verdict from RESULTS (every needed job's result), EVENT, APP (e2e wanted), E2E (its result) and REUSE (reused tree); LIGHT=true (with HEAD_BRANCH) never passes.
set -uo pipefail

case " ${RESULTS:?} " in *" failure "* | *" cancelled "*) echo "a job failed or was cancelled"; exit 1 ;; esac

# A green gate means everything ran: the tree reuse and the release gate read it.
if [ "${LIGHT:-}" = true ]; then
  echo "the full set did not run; start it with: gh workflow run ci.yml --ref ${HEAD_BRANCH:?}"
  exit 1
fi

# Only a reused push, or a pull request that touches no app path, may skip the e2e.
: "${EVENT:?}" "${APP:?}" "${E2E:?}"
if [ "$EVENT" = push ] && [ "${REUSE:-}" = true ]; then exit 0; fi
if { [ "$EVENT" != pull_request ] || [ "$APP" = true ]; } && [ "$E2E" != success ]; then
  echo "e2e is required for ${EVENT} but its result is ${E2E}"
  exit 1
fi
