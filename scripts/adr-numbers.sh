#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails when two ADR files, superseded/ included, share a number (docs/dev/adr/README.md).
set -uo pipefail

DIR=${ADR_DIR:-docs/dev/adr}

declare -A seen
declare -A clashes
failed=0
shopt -s nullglob
for path in "$DIR"/[0-9][0-9][0-9][0-9]-*.md "$DIR"/superseded/[0-9][0-9][0-9][0-9]-*.md; do
  name=${path#"$DIR"/}
  number=${name##*/}
  number=${number:0:4}
  if [ -n "${seen[$number]-}" ]; then
    seen[$number]+=" $name"
    clashes[$number]=1
  else
    seen[$number]=$name
  fi
done
for number in $(printf '%s\n' "${!clashes[@]}" | sort); do
  echo "$DIR: ADR number $number is used by: ${seen[$number]}; the PR that merges second takes the next free number"
  failed=1
done
exit $failed
