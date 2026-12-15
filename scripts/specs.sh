#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Checks docs/dev/specs/ and its index against the tests and TODO.md (docs/dev/specs/README.md, ADR 0015).
# One awk pass per stage, 0.6 s on the full tree (the old bash loop with one grep per criterion took 36 s).
set -uo pipefail

SPECS=${SPECS_DIR:-docs/dev/specs}
TESTS=${TESTS_DIR:-tests}
TODO=${TODO_FILE:-TODO.md}
ALLOWED=$SPECS/markers-allowed.txt
BASE=${SPECS_BASE:-origin/main}
STATUSES='draft|accepted|implemented|removed'
ID='[A-Z]+-[0-9]{3}'

failed=0
fail() {
  echo "$1"
  failed=1
}

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# One line per criterion: <criterion id> <spec status> <kind: open|gap|removed> <file>
: >"$work/criteria"
: >"$work/ids"

# One awk pass over every spec file (a bash loop with a grep per file and criterion took two minutes).
mapfile -t spec_files < <(find "$SPECS" -mindepth 2 -name '*.md' | sort)
if [ "${#spec_files[@]}" -gt 0 ]; then
  awk -v work="$work" -v statuses="$STATUSES" '
    function finish(   i) {
      if (file == "") return
      if (id == "") { print file ": the file name must start with an ID such as GRID-001"; bad = 1; file = ""; return }
      print id >> (work "/ids")
      if (!title) { print file ": the first heading must be \047# " id " – <title>\047"; bad = 1 }
      if (status == "") { print file ": needs \047- Status: <" statuses ">\047"; bad = 1 }
      if (!area) { print file ": needs \047- Area: …\047"; bad = 1 }
      if (!origin) { print file ": needs \047- Origin: …\047"; bad = 1 }
      if (!depends) { print file ": needs \047- Depends on: …\047"; bad = 1 }
      for (i = 1; i <= n; i++) {
        if (kind[i] == "error") print file ": criterion heading must be \047### " id ".<n> – <title>\047: " crit[i] >> (work "/errors")
        else print crit[i], (status == "" ? "none" : status), kind[i], file >> (work "/criteria")
      }
      file = ""
    }
    FNR == 1 {
      finish()
      file = FILENAME; n = 0; title = area = origin = depends = 0; status = ""; id = ""
      name = file; sub(/.*\//, "", name); sub(/\.md$/, "", name)
      if (match(name, /^[A-Z]+-[0-9][0-9][0-9]/)) id = substr(name, 1, RLENGTH)
    }
    id == "" { next }
    $0 ~ ("^# " id " – .+") { title = 1 }
    status == "" && $0 ~ ("^- Status: (" statuses ")$") { status = $0; sub(/^- Status: /, "", status) }
    /^- Area: ./ { area = 1 }
    /^- Origin: ./ { origin = 1 }
    /^- Depends on: ./ { depends = 1 }
    /^### / {
      n++
      if (match($0, "^### " id "\\.[0-9]+ – ")) {
        crit[n] = substr($0, 5, RLENGTH - 7); kind[n] = "open"
        if ($0 ~ / \(gap\)$/) kind[n] = "gap"
        if ($0 ~ / \(removed\)$/) kind[n] = "removed"
      } else { crit[n] = $0; kind[n] = "error" }
    }
    END { finish(); exit bad }
  ' "${spec_files[@]}" || failed=1
fi

# The index lists every spec file, and names no file that is missing.
INDEX="$SPECS/README.md"
if [ -f "$INDEX" ]; then
  index_text=$(<"$INDEX")
  for file in "${spec_files[@]}"; do
    [[ $index_text == *"](${file#"$SPECS"/})"* ]] || fail "$file: not listed in $INDEX"
  done
  for link in $(grep -oE '\]\([a-z0-9-]+/[A-Za-z0-9-]+\.md\)' "$INDEX" | sed -E 's/^\]\((.*)\)$/\1/'); do
    [ -f "$SPECS/$link" ] || fail "$INDEX: names $link, which does not exist"
  done
else
  fail "$INDEX: the spec index is missing"
fi

[ -f "$work/errors" ] && { cat "$work/errors"; failed=1; }
for id in $(sort "$work/ids" | uniq -d); do fail "$id: used by more than one spec"; done
for id in $(cut -d' ' -f1 "$work/criteria" | sort | uniq -d); do fail "$id: criterion listed twice"; done

# Markers: a line '// spec: GRID-001.3' (or '# spec:', '* spec:'), several IDs comma-separated.
grep -rnE "^[[:space:]]*(//|#|\*) spec: " "$TESTS" 2>/dev/null |
  awk -F: '{
    where = $1 ":" $2
    rest = substr($0, index($0, "spec: ") + 6)
    while (match(rest, /[A-Z]+-[0-9][0-9][0-9]\.[0-9]+/)) {
      print substr(rest, RSTART, RLENGTH), where
      rest = substr(rest, RSTART + RLENGTH)
    }
  }' >"$work/markers"

awk '
  FILENAME == ARGV[1] { if (!($1 in status)) { status[$1] = $2; kind[$1] = $3 } next }
  {
    c = $1; where = $2
    if (!(c in status)) { print where ": spec: " c " names no criterion"; next }
    if (status[c] == "draft" || status[c] == "removed") print where ": spec: " c " belongs to a " status[c] " spec"
    if (kind[c] == "removed") print where ": spec: " c " is a removed criterion"
  }' "$work/criteria" "$work/markers" >"$work/marker-errors"
[ -s "$work/marker-errors" ] && { cat "$work/marker-errors"; failed=1; }

# An untested criterion prints its message; a (gap) prints GAP and is checked against TODO.md.
while IFS= read -r line; do
  if [[ $line == "GAP "* ]]; then
    read -r _ criterion file <<<"$line"
    grep -qwF "$criterion" "$TODO" || fail "$file: $criterion is a (gap) with no $TODO item naming it"
  else
    fail "$line"
  fi
done < <(awk '
  FILENAME == ARGV[1] { tested[$1] = 1; next }
  $2 == "implemented" {
    if ($3 == "open" && !($1 in tested)) print $4 ": " $1 " has no test; mark one with \047// spec: " $1 "\047 or mark the criterion (gap)"
    else if ($3 == "gap") print "GAP " $1 " " $4
  }' "$work/markers" "$work/criteria")

# A marker counts only in a test that runs and asserts; the allow-list never grows past the base branch's.
base_allowed=
git show "$BASE:$ALLOWED" >"$work/base-allowed" 2>/dev/null && base_allowed=$work/base-allowed
node "$(dirname "$0")/spec-markers.mjs" "$TESTS" "$ALLOWED" $base_allowed || failed=1

exit $failed
