#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails on a UI or user-doc word the glossary replaced: picture, Retry, display-only Done, honey frame,
# and every `Not: *word* → *Term*` clause of docs/dev/04-glossary.md (format there).
set -uo pipefail

# Buttons that leave a mode, the filter sheet and a job's status word keep "Done"; every display-only dialog says "Close".
DONE_OK='/((SelectionRow|TagEntry|FilterSheet|EditTitleRow)\.vue|feedback-text\.ts)$'

PICTURE='(^|[^[:alnum:]])[Pp]ictures?([^[:alnum:]]|$)'
RETRY='(^|[^[:alnum:]])[Rr]etry([^[:alnum:]]|$)'

GLOSSARY=docs/dev/04-glossary.md
[[ -f $GLOSSARY ]] || { echo "$GLOSSARY is missing"; exit 1; }

# Each pair is "word<TAB>term": a word the glossary says not to use, and what to say.
pairs=() patterns=()
while IFS= read -r clause; do
  clause=${clause#*Not: }
  left=${clause%% → *}
  term=${clause#* → }
  term=${term%%|*}
  term=$(sed -E 's/[*[:space:]]+$//; s/^[*[:space:]]+//; s/[*]*\.$//; s/\*//g' <<<"$term")
  while IFS= read -r word; do
    word=${word//\*/}
    pairs+=("$word"$'\t'"$term")
    patterns+=("(^|[^[:alnum:]])$(sed 's/[][\.*^$+?(){}|]/\\&/g' <<<"${word,,}")([^[:alnum:]]|\$)")
  done < <(grep -oE '\*[^*]+\*' <<<"$left")
done < <(grep -E 'Not: .* → ' "$GLOSSARY" | grep -v '`Not:')

# Prints "word<TAB>term" for each glossary word found in $1.
glossary_hits() {
  local text=${1,,} i
  for i in "${!patterns[@]}"; do
    [[ $text =~ ${patterns[i]} ]] && echo "${pairs[i]}"
  done
}

failed=0
report() {
  echo "$1"
  failed=1
}

while IFS= read -r file; do
  while IFS= read -r line; do
    text=${line#*:}
    lineno=${line%%:*}
    while IFS= read -r literal; do
      [[ $literal == "'honeycomb'" ]] && continue
      while IFS=$'\t' read -r word term; do
        report "$file:$lineno: UI text says $word, the glossary says $term: $literal"
      done < <(glossary_hits "$literal")
      [[ $literal == *' '* || $literal == "'Done'" ]] || continue
      [[ $literal =~ $PICTURE ]] && report "$file:$lineno: UI text says picture, the UI says photo: $literal"
      [[ $literal =~ $RETRY ]] && report "$file:$lineno: UI text says retry, the UI says Try again: $literal"
      [[ $literal == "'Done'" && ! $file =~ $DONE_OK ]] && report "$file:$lineno: a display-only dialog says Close, not Done"
    done < <(grep -oE "'[^']*'" <<<"$text")
  done < <(grep -nE "'honeycomb'" "$file")
done < <(grep -rlE "'honeycomb'" src --include='*.ts' --include='*.vue' 2>/dev/null)

while IFS= read -r line; do
  report "honey frame is called the primary frame: $line"
done < <(grep -rniE 'honey[ -](frame|bracket)' docs src 2>/dev/null | cut -c1-160)

# User docs: prose only, code spans are left out.
while IFS=: read -r file lineno text; do
  while IFS=$'\t' read -r word term; do
    report "$file:$lineno: the user docs say $word, the glossary says $term"
  done < <(glossary_hits "$(sed 's/`[^`]*`//g' <<<"$text")")
done < <(grep -rn '' docs/user 2>/dev/null)

exit $failed
