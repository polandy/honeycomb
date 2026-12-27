#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Verdict of the check `full set` from NEEDS, the `needs` context as JSON: passes only when every job, quick and costly,
# succeeded, or was skipped for a reason checked here (docs/dev/ci.md).
set -uo pipefail

FULL_REF=refs/heads/fanin/full
MAIN_REF=refs/heads/main
: "${EVENT:?}" "${REF:?}"

# Job -> the group of changed paths it belongs to; `always` has none and may never be skipped.
declare -A GROUP=(
  [workflows]=always [reuse]=always [conventions]=always [markdown]=markdown
  [php]=php [php-coverage]=php [php-db]=php
  [typescript-static]=ts [typescript-tests]=ts [typescript]=ts [xmp-interop]=ts
  [e2e]=app [package-install]=app [mutation-safety-php]=safety [mutation-safety-ts]=safety
)

red() { echo "$1"; exit 1; }

declare -A result=() output=()
while read -r kind key value; do
  case $kind in result) result[$key]=$value ;; output) output[$key]=$value ;; esac
done < <(jq -r '(to_entries[] | "result \(.key) \(.value.result)"), (.changes.outputs // {} | to_entries[] | "output \(.key) \(.value)")' <<<"${NEEDS:-}")

[ "${result[changes]:-}" = success ] || red "the job changed paths is '${result[changes]:-}', so nothing says which jobs are needed"
[ "${output[light]:-}" != true ] || red "the full set did not run; start it with: gh run rerun ${RUN_ID:?}"

case "${output[costly]:-}" in
  true) ;;
  false)
    [ "$EVENT" = pull_request ] || red "only a pull request may put the costly jobs off, not $EVENT"
    # ci.yml gives this run another name, so no check named `full set` passes here.
    echo "the full set did not run; it runs at the merge turn, on a push to fanin/full or fanin/train"
    exit 0
    ;;
  *) red "nothing says whether the costly jobs run" ;;
esac

# Only these runs read changed paths; every other one needs every job, unless main reuses a proven tree.
by_paths=false reused=false
case "$EVENT $REF" in
  "pull_request "* | "push $FULL_REF") by_paths=true ;;
  "push $MAIN_REF") [ "${output[reuse]:-}" != true ] || reused=true ;;
esac

failed=0
for job in "${!result[@]}"; do
  [ "$job" = changes ] || [ -n "${GROUP[$job]:-}" ] || { echo "$job has no group in this script"; failed=1; }
done
for job in "${!GROUP[@]}"; do
  group=${GROUP[$job]} got=${result[$job]:-}
  if [ "$got" = success ]; then echo "$job: success"
  elif [ "$got" = skipped ] && [ "$group" != always ] && [ "$reused" = true ]; then echo "$job: reused, the same tree passed before"
  elif [ "$got" = skipped ] && [ "$by_paths" = true ] && [ "${output[$group]:-}" = false ]; then echo "$job: not needed, no path of it changed"
  else echo "$job is '$got', want 'success'"; failed=1; fi
done
[ "$failed" = 0 ] || red "the full set is not complete"
echo "every job of the full set succeeded or was not needed"
