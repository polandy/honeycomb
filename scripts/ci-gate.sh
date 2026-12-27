#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# CI gate verdict from RESULTS (every needed job's result), EVENT, APP (e2e wanted), E2E (its result) and REUSE (reused tree); LIGHT=true (with RUN_ID) never passes.
# QUICK and COSTLY say which half of the jobs the run started (scripts/ci-turn.sh).
set -uo pipefail

case " ${RESULTS:?} " in *" failure "* | *" cancelled "*) echo "a job failed or was cancelled"; exit 1 ;; esac

if [ "${LIGHT:-}" = true ]; then
  echo "the full set did not run; start it with: gh run rerun ${RUN_ID:?}"
  exit 1
fi

# Only a push to fanin/full starts no quick jobs, and ci.yml then gives this check another name.
if [ "${EVENT:-}" = push ] && [ "${QUICK:-}" = false ]; then
  echo "the quick jobs did not run; \`CI gate\` of the pull request run judges them"
  exit 0
fi
if [ "${EVENT:-}" = pull_request ] && [ "${COSTLY:-}" = false ]; then
  echo "the full set did not run, only the quick jobs did; the merge also needs a green \`full set\` on this commit"
  exit 0
fi

# Only a reused push, or a pull request that touches no app path, may skip the e2e.
: "${EVENT:?}" "${APP:?}" "${E2E:?}" "${QUICK:?}" "${COSTLY:?}"
if [ "$EVENT" = push ] && [ "${REUSE:-}" = true ]; then exit 0; fi
if { [ "$EVENT" != pull_request ] || [ "$APP" = true ]; } && [ "$E2E" != success ]; then
  echo "e2e is required for ${EVENT} but its result is ${E2E}"
  exit 1
fi
