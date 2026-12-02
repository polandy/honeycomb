#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Test for scripts/verify-tiers.sh: the tier, the per-tree record and the skipped-stage list.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
root=$(pwd)

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
failed=0
check() {
  if [ "$2" != "$3" ]; then
    echo "FAIL $1: want '$3', got '$2'"
    failed=1
  fi
}

check "default tier" "$(source scripts/verify-tiers.sh; verify_mode)" tiered
check "--full tier" "$(source scripts/verify-tiers.sh; verify_mode --full)" full
check "VERIFY_FULL tier" "$(VERIFY_FULL=1 bash -c 'source scripts/verify-tiers.sh; verify_mode')" full
check "other argument" "$(source scripts/verify-tiers.sh; verify_mode --other)" tiered

# A scratch repository: the record follows the working tree and the commit messages.
repo="$work/repo"
git init -q -b main "$repo"
git -C "$repo" config user.email t@example.com
git -C "$repo" config user.name t
echo one >"$repo/a"
git -C "$repo" add a
git -C "$repo" commit -q -m first
run() { (cd "$repo" && VERIFY_BASE=main bash -c "source '$root/scripts/verify-tiers.sh'; $1"); }

check "unrecorded tree" "$(run 'verify_reuse tiered; echo $?')" 1
run 'verify_remember tiered'
check "recorded tree" "$(run 'verify_reuse tiered')" "reused: this tree already passed verify (tiered); VERIFY_FORCE=1 runs it again"
check "tiered record skips no full run" "$(run 'verify_reuse full; echo $?')" 1
check "VERIFY_FORCE" "$(VERIFY_FORCE=1 run 'verify_reuse tiered; echo $?')" 1

echo two >>"$repo/a"
check "edited tracked file" "$(run 'verify_reuse tiered; echo $?')" 1
run 'verify_remember tiered'
echo new >"$repo/untracked"
check "new untracked file" "$(run 'verify_reuse tiered; echo $?')" 1
rm "$repo/untracked"
check "tree back to a recorded one" "$(run 'verify_reuse tiered' | cut -c1-6)" reused

# A full pass covers the tiered tier, and a commit message other than the recorded ones does not reuse.
run 'verify_remember full'
check "full record covers tiered" "$(run 'verify_reuse tiered' | cut -c1-6)" reused
git -C "$repo" checkout -q -b feature
git -C "$repo" commit -q --allow-empty -m "feat: x"
check "new commit message" "$(run 'verify_reuse tiered; echo $?')" 1

# A red run is never recorded, and a tree that cannot be keyed is neither reused nor recorded.
git -C "$repo" commit -q --allow-empty -m "feat: y"
run 'verify_finish tiered 1'
check "red run not recorded" "$(run 'verify_reuse tiered; echo $?')" 1
run 'verify_finish tiered 0'
check "green run recorded" "$(run 'verify_reuse tiered' | cut -c1-6)" reused
# A moved base changes which tests --changed picks, so the record does not outlive it.
git -C "$repo" branch -f main "$(git -C "$repo" commit-tree -m moved -p main "$(git -C "$repo" rev-parse 'main^{tree}')")"
check "moved base" "$(run 'verify_reuse tiered; echo $?')" 1
nogit="$work/nogit"
mkdir "$nogit"
check "unkeyable tree: no reuse" "$(cd "$nogit" && bash -c "source '$root/scripts/verify-tiers.sh'; verify_reuse tiered 2>/dev/null; echo \$?")" 1
check "unkeyable tree: no record" "$(cd "$nogit" && bash -c "source '$root/scripts/verify-tiers.sh'; verify_finish tiered 0 2>/dev/null; echo \$?; ls -A")" "0"

# Skipped stages are named at the end of the run.
skipped_got=$(VERIFY_CLOCK="echo 0" bash -c 'source scripts/verify-steps.sh; skip "phpunit db"; skip "e2e oldest"; verify_total')
check "skipped list" "$skipped_got" "skipped (CI runs them): phpunit db, e2e oldest
total 0s"
check "no skipped line" "$(VERIFY_CLOCK='echo 0' bash -c 'source scripts/verify-steps.sh; verify_total')" "total 0s"

# Two worktrees take different slots by default, and one worktree always the same.
slot_of() { (cd "$1" && env -u HONEYCOMB_E2E_LOCK bash -c "source '$root/scripts/verify-steps.sh'; e2e_lock_path"); }
mkdir "$work/w1" "$work/w2"
a=$(slot_of "$work/w1") b=$(slot_of "$work/w2") c=$(slot_of "$work/w1")
check "same worktree, same slot" "$a" "$c"
if [ "$a" = "$b" ]; then
  echo "FAIL two worktrees must not share an e2e slot: $a"
  failed=1
fi
check "HONEYCOMB_E2E_LOCK wins" "$(HONEYCOMB_E2E_LOCK=/x bash -c 'source scripts/verify-steps.sh; e2e_lock_path')" /x

exit $failed
