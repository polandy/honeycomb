#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Refuses a pipe into a grep that stops at its match: under pipefail the writer's broken pipe turns the match into a miss. Use a here-string.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

# A pipe, then grep with an option that stops early (-q, -l, -L, -m) or its output in /dev/null.
arg="([[:space:]]+('[^']*'|\"[^\"]*\"|[^[:space:]'\"|;&()<>]+|2>[^[:space:]]+))*"
quiet='[[:space:]]+(-[A-Za-z]*[qlLm][A-Za-z0-9]*|--(quiet|silent|max-count|files-with(out)?-match(es)?)|(1|&)?>>?[[:space:]]*"?/dev/null)([^A-Za-z0-9_-]|$)'
pipe='(^|[^|])[|]&?[[:space:]]*([({][[:space:]]*)?((command|env|if|while|until|then|do|!|[A-Za-z_]+=[^[:space:]]*)[[:space:]]+)*[ef]?grep'
# Prints file:line:command for each hit; a command split after a pipe or by a backslash is one line.
scan() {
  awk '
    FNR == 1 { held = "" }
    /^[[:space:]]*(#|$)/ { next }
    { if (held == "") start = FNR; held = held $0 }
    /(\||\\)[[:space:]]*$/ { sub(/\\[[:space:]]*$/, " ", held); next }
    { print FILENAME ":" start ":" held; held = "" }
  ' "$@" | grep -E -- "$pipe$arg$quiet"
}

failed=0
work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
p='|'
# $1 name, $2 hit or clean, $3 the script text.
case_() {
  local got=clean
  printf '%s\n' "$3" >"$work/case.sh"
  [ -z "$(scan "$work/case.sh")" ] || got=hit
  [ "$got" = "$2" ] || { echo "FAIL $1: want $2 got $got"; failed=1; }
}
case_ short hit "a $p grep -q x"
case_ joined-flags hit "a $p grep -qxF -- \"\$x\""
case_ separate-flag hit "a $p grep -E 'a$p b' -q"
case_ long-flag hit "a $p grep --quiet x"
case_ assignment hit "a $p LC_ALL=C grep -q x"
case_ group hit "a $p { grep -q x; }"
case_ to-dev-null hit "a $p grep x >/dev/null"
case_ next-line hit "a $p"$'\n  grep -q x'
case_ backslash hit "a \\"$'\n'"  $p grep -q x"
case_ glued hit "a $p grep -q x&&b"
case_ glued-flag hit "a $p grep -q&&b"
case_ first-match hit "a $p grep -m1 x"
case_ max-count hit "a $p grep --max-count=1 x"
case_ names-only hit "a $p grep -l x"
case_ negated hit "a $p ! grep -q x"
case_ condition hit "a $p if grep -q x; then :; fi"
case_ quoted-dev-null hit "a $p grep x >\"/dev/null\""
case_ comment-between hit "a $p"$'\n# why\n\n  grep -q x'
case_ here-string clean 'grep -q x <<<"$out"'
case_ or-list clean "a $p$p grep -q x file"
case_ reads-all clean "a $p grep -c x"
case_ errors-only clean "a $p grep x 2>/dev/null"
case_ comment clean "# a $p grep -q x"

# Every script here, sourced ones included, and any other that sets pipefail.
mapfile -t scripts < <(git ls-files --cached --others --exclude-standard -- '*.sh' '.githooks/*')
checked=()
for script in "${scripts[@]}"; do
  if [[ $script == scripts/* ]] || grep -q pipefail "$script"; then checked+=("$script"); fi
done
[ "${#checked[@]}" -gt 0 ] || { echo "FAIL no script found"; failed=1; }
hits=$(scan "${checked[@]}")
[ -z "$hits" ] || { echo "FAIL a pipe into a quiet grep (use a here-string):"; printf '  %s\n' "$hits"; failed=1; }
exit $failed
