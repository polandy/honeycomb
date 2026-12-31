#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/words.sh: one source or doc line in, pass or fail out.
set -uo pipefail
cd "$(dirname "$0")" || exit 1

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

failed=0
expect() {
  local name=$1 want=$2 file=$3 content=$4 got
  find "$work" -mindepth 1 -delete && mkdir -p "$work/$(dirname "$file")"
  mkdir -p "$work/docs/dev"
  printf '%s\n' '| **x** | Y. Not: *renamings* → *New names*. |' '- **Avoid** a' '  Not: *discard*, *unreject* → *Pick, Reject or Unflag*' >"$work/docs/dev/04-glossary.md"
  printf '%s\n' "$content" >"$work/$file"
  if (cd "$work" && "$OLDPWD/words.sh") >/dev/null 2>&1; then got=pass; else got=fail; fi
  if [ "$got" != "$want" ]; then
    echo "FAIL $name: want $want got $got"
    failed=1
  fi
}

expect photo-text pass src/a.ts "t('honeycomb', 'Moved {count} photos')"
expect picture-text fail src/a.ts "t('honeycomb', 'No pictures match')"
expect picture-plural-of-n fail src/a.vue "n('honeycomb', '{count} photo', '{count} pictures', count)"
expect picture-in-code pass src/a.ts "t('honeycomb', '{name}', { name: row.picture.baseName })"
expect retry-word fail src/a.vue "t('honeycomb', 'Retry failed files')"
expect try-again pass src/a.vue "t('honeycomb', 'Try again')"
expect done-display-only fail src/components/CullFinished.vue "t('honeycomb', 'Done')"
expect done-leaves-mode pass src/components/SelectionRow.vue "t('honeycomb', 'Done')"
expect done-leaves-edit pass src/edit/EditTitleRow.vue "t('honeycomb', 'Done')"
expect close pass src/components/CullFinished.vue "t('honeycomb', 'Close')"
expect honey-frame-doc fail docs/user/culling.md 'a honey frame marks a series'
expect honey-bracket-doc fail docs/dev/specs/a.md 'the honey-bracket'
expect primary-frame-doc pass docs/user/culling.md 'a primary frame marks a series'

expect glossary-ui-word fail src/a.ts "t('honeycomb', 'Discard all')"
expect glossary-single-word fail src/a.vue "t('honeycomb', 'unreject')"
expect glossary-list-second fail src/a.ts "t('honeycomb', 'Unreject {name}')"
expect glossary-term-ok pass src/a.ts "t('honeycomb', 'Pick all')"
expect glossary-part-of-word pass src/a.ts "t('honeycomb', 'Discarded files')"
expect glossary-code-identifier pass src/a.ts "const discard = t('honeycomb', 'Rate')"
expect glossary-user-doc fail docs/user/a.md 'The renamings are listed.'
expect glossary-user-doc-code-span pass docs/user/a.md 'The `renamings` key.'
expect glossary-dev-doc pass docs/dev/specs/a.md 'The renamings are listed.'

# the failure names file:line, the word and the term
mkdir -p "$work/src" && printf '%s\n' "t('honeycomb', 'No discard here')" >"$work/src/m.ts"
out=$(cd "$work" && "$OLDPWD/words.sh")
[[ $out == *"src/m.ts:1: UI text says discard, the glossary says Pick, Reject or Unflag"* ]] || { echo "FAIL message: $out"; failed=1; }

# each word is reported with its own term, also with several in one text
printf '%s\n' "t('honeycomb', 'unreject and renamings')" >"$work/src/m.ts"
out=$(cd "$work" && "$OLDPWD/words.sh")
want=$'src/m.ts:1: UI text says renamings, the glossary says New names: \'unreject and renamings\'\nsrc/m.ts:1: UI text says unreject, the glossary says Pick, Reject or Unflag: \'unreject and renamings\''
[ "$out" = "$want" ] || { echo "FAIL several words: $out"; failed=1; }

exit $failed
