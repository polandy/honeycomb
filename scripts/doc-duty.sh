#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails when a path in docs/dev/doc-duty.map changes without its document or a Docs-Unchanged line.
set -uo pipefail

MAP=${DOC_DUTY_MAP:-docs/dev/doc-duty.map}
# Release PRs carry no docs; stdin is drained first so the producer is not killed by SIGPIPE.
case ${SPEC_HEAD_REF-} in release-please--branches--*) cat >/dev/null; exit 0 ;; esac
message=${SPEC_MESSAGE-}
message=${message//$'\r'/}

failed=0
rules=()
while IFS= read -r line; do
  [[ $line =~ ^[[:space:]]*(#|$) ]] && continue
  if [[ $line =~ ^([^[:space:]]+)\ -\>\ ([^[:space:]]+)$ ]]; then
    rules+=("${BASH_REMATCH[1]} ${BASH_REMATCH[2]}")
    [ -f "${BASH_REMATCH[2]}" ] || { echo "$MAP: $line: the document does not exist"; failed=1; }
  else
    echo "$MAP: expected '<path glob> -> <document>': $line"
    failed=1
  fi
done <"$MAP"

changed=()
while IFS= read -r path; do
  [ -n "$path" ] && changed+=("$path")
done

doc_changed() {
  local path
  for path in "${changed[@]}"; do [ "$path" = "$1" ] && return 0; done
  return 1
}
excused() { grep -qE "^Docs-Unchanged: +$1 +[^ ]" <<<"$message"; }

declare -A reported=()
for rule in "${rules[@]}"; do
  glob=${rule% *} doc=${rule#* }
  for path in "${changed[@]}"; do
    # shellcheck disable=SC2254
    case $path in $glob) ;; *) continue ;; esac
    [ -z "${reported[$doc]-}" ] || continue
    if ! doc_changed "$doc" && ! excused "$doc"; then
      echo "$path changed but $doc did not."
      echo "Update it in this pull request, or add 'Docs-Unchanged: $doc <reason>' to its description."
      reported[$doc]=1
      failed=1
    fi
  done
done
exit $failed
