#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails when behaviour and spec change apart without a trailer saying why (docs/dev/specs/README.md).
set -uo pipefail

SPECS=${SPECS_DIR:-docs/dev/specs}
# Release PRs carry no spec; stdin is drained first so the producer is not killed by SIGPIPE.
case ${SPEC_HEAD_REF-} in release-please--branches--*) cat >/dev/null; exit 0 ;; esac
message=${SPEC_MESSAGE-}
message=${message//$'\r'/}

behaviour=false spec_changed=false implemented_spec=false code_or_tests=false
while IFS= read -r path; do
  [ -n "$path" ] || continue
  case $path in
    lib/* | src/* | appinfo/* | templates/* | css/*) behaviour=true code_or_tests=true ;;
    tests/*) code_or_tests=true ;;
    "$SPECS"/README.md) ;;
    "$SPECS"/*.md)
      spec_changed=true
      # A deleted spec counts as implemented, so removing one needs code or a reason too.
      if [ ! -f "$path" ] || grep -qE '^- Status: implemented$' "$path"; then implemented_spec=true; fi
      ;;
  esac
done

trailer() { grep -qE "^$1: *[^ ]" <<<"$message"; }

failed=0
if $behaviour && ! $spec_changed && ! trailer Spec-Unchanged; then
  echo "Behaviour code changed but no spec in $SPECS/ did."
  echo "Update the spec in this pull request, or add 'Spec-Unchanged: <reason>' to its description."
  failed=1
fi
if $implemented_spec && ! $code_or_tests && ! trailer Spec-Only; then
  echo "An implemented spec in $SPECS/ changed but no code or test did."
  echo "Change the code and tests with it, or add 'Spec-Only: <reason>' to the description."
  failed=1
fi

# A marker added in tests must name a criterion this change adds or changes (docs/dev/specs/README.md rule 4).
base=${SPEC_BASE:-origin/main}
if ! trailer Spec-Unchanged && git rev-parse --verify -q "$base^{commit}" >/dev/null 2>&1 &&
  git merge-base "$base" HEAD >/dev/null 2>&1; then
  # Lines of each spec file this change touches; a pure deletion touches the lines around it.
  touched=$(git diff -U0 "$base...HEAD" -- "$SPECS" | awk '
    /^\+\+\+ b\// { file = substr($0, 7); next }
    /^@@/ { split($3, p, ","); start = substr(p[1], 2); count = (p[2] == "" ? 1 : p[2])
      if (count == 0) { print file ":" start; print file ":" start + 1 }
      else for (i = 0; i < count; i++) print file ":" start + i }')
  changed_ids=$(
    for file in $(cut -d: -f1 <<<"$touched" | sort -u); do
      [ -f "$file" ] || continue
      lines=$(grep -F "$file:" <<<"$touched" | cut -d: -f2)
      awk -v lines="$lines" 'BEGIN { n = split(lines, a, "\n"); for (i = 1; i <= n; i++) hit[a[i]] = 1 }
        /^#+ / { id = ""; if (match($0, /^#+ [A-Z]+-[0-9]+\.[0-9]+ /)) { id = $2 } }
        (NR in hit) && id != "" && $0 ~ /[^ \t]/ { print id }' "$file"
    done | sort -u)
  markers=$(git diff -U0 "$base...HEAD" -- tests | awk '
    function emit(kind, rest,   n, ids, i) {
      n = split(rest, ids, /[ ,]+/)
      for (i = 1; i <= n; i++) if (ids[i] != "") print kind "\t" file "\t" line "\t" ids[i] }
    /^\+\+\+ b\// { file = substr($0, 7); next }
    /^@@/ { split($3, p, ","); line = substr(p[1], 2) - 1; next }
    /^-[ \t]*(\/\/|#|\*) spec: / { rest = $0; sub(/^-[ \t]*(\/\/|#|\*) spec: /, "", rest); emit("-", rest); next }
    /^\+/ { line++
      if ($0 ~ /^\+[ \t]*(\/\/|#|\*) spec: /) { rest = $0; sub(/^\+[ \t]*(\/\/|#|\*) spec: /, "", rest); emit("+", rest) } }')
  while IFS=$'\t' read -r kind file line id; do
    [ "$kind" = "+" ] || continue
    # A marker removed from the same file counts as moved, not new.
    awk -F'\t' -v f="$file" -v i="$id" '$1 == "-" && $2 == f && $4 == i { found = 1 } END { exit !found }' <<<"$markers" && continue
    grep -qxF -- "$id" <<<"$changed_ids" && continue
    echo "$file:$line: marker $id names a criterion this change does not add or change."
    echo "Mark the test with the criterion it proves, change $id in $SPECS/ in this pull request, or add 'Spec-Unchanged: <reason>' to the description."
    failed=1
  done <<<"$markers"
fi
exit $failed
