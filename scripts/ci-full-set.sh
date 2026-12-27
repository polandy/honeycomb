#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Verdict of the check `full set`: passes only when every costly job succeeded, or was skipped for a reason checked here (docs/dev/ci.md).
set -uo pipefail

FULL_REF=refs/heads/fanin/full
MAIN_REF=refs/heads/main
: "${EVENT:?}" "${REF:?}"

red() { echo "$1"; exit 1; }

[ "${CHANGES:-}" = success ] || red "the job changed paths is '${CHANGES:-}', so nothing says which costly jobs are needed"
[ "${LIGHT:-}" != true ] || red "the full set did not run; start it with: gh run rerun ${RUN_ID:?}"

case "${COSTLY:-}" in
  true) ;;
  false)
    [ "$EVENT" = pull_request ] || red "only a pull request may put the costly jobs off, not $EVENT"
    # ci.yml gives this run another name, so no check named `full set` passes here.
    echo "the full set did not run; it runs at the merge turn, on a push to fanin/full or fanin/train"
    exit 0
    ;;
  *) red "nothing says whether the costly jobs run" ;;
esac

if [ "$EVENT" = push ] && [ "$REF" = "$MAIN_REF" ] && [ "${REUSE:-}" = true ]; then
  echo "reused: the same tree passed the full set before"
  exit 0
fi

# Only these runs read changed paths; every other one needs every costly job.
by_paths=false
if [ "$EVENT" = pull_request ] || { [ "$EVENT" = push ] && [ "$REF" = "$FULL_REF" ]; }; then by_paths=true; fi

failed=0
# judge <job> <result> <whether its paths changed>
judge() {
  if [ "$2" = success ]; then echo "$1: success"
  elif [ "$2" = skipped ] && [ "$by_paths" = true ] && [ "$3" = false ]; then echo "$1: not needed, no path of it changed"
  else echo "$1 is '$2', want 'success'"; failed=1; fi
}
judge e2e "${E2E:-}" "${APP:-}"
judge package-install "${PACKAGE_INSTALL:-}" "${APP:-}"
judge php-db "${PHP_DB:-}" "${PHP:-}"
judge mutation-safety-php "${MUTATION_SAFETY_PHP:-}" "${SAFETY:-}"
judge mutation-safety-ts "${MUTATION_SAFETY_TS:-}" "${SAFETY:-}"
[ "$failed" = 0 ] || red "the full set is not complete"
echo "every costly job succeeded or was not needed"
