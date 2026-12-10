#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails on a docker run that mounts the checkout without --user, so a container never leaves root-owned files in a worktree.
# An exemption is a comment line right above it: "# docker-user-exempt: <why it writes nothing into the mount>".
# Usage: scripts/docker-user.sh [<script>...]  (default: scripts/*.sh and the skill helpers)
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

MOUNT='(-v|--volume)[ =]"?(\$PWD|\$\{PWD|\$\(realpath)'
USER_FLAG='(--user|-u)[ =]"?\$\(id -u\)'
EXEMPT='^[[:space:]]*# docker-user-exempt: [^ ]'

files=("$@")
[ ${#files[@]} -gt 0 ] || files=(scripts/*.sh .claude/skills/*/helpers/*.sh)

failed=0
for file in "${files[@]}"; do
  case "$file" in */test-*.sh) continue ;; esac
  statement='' previous='' start=0 exempt=0 number=0
  while IFS= read -r line || [ -n "$line" ]; do
    number=$((number + 1))
    if [ -z "$statement" ]; then
      start=$number
      exempt=0
      [[ $previous =~ $EXEMPT ]] && exempt=1
    fi
    previous=$line
    if [[ $line == *\\ ]]; then
      statement+="${line%\\} "
      continue
    fi
    statement+=$line
    if [[ $statement == *"docker run"* && ! $statement =~ ^[[:space:]]*# && $statement =~ $MOUNT ]] &&
      ! [[ $statement =~ $USER_FLAG ]] && [ "$exempt" -eq 0 ]; then
      echo "$file:$start: docker run mounts the checkout without --user \"\$(id -u):\$(id -g)\"; add it or a '# docker-user-exempt: <why>' line above"
      failed=1
    fi
    statement=''
  done <"$file"
done
exit $failed
