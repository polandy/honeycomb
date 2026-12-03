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

check "unrecorded tree" "$(run 'verify_reuse tiered "$(verify_key)"; echo $?')" 1
run 'verify_finish tiered 0 "$(verify_key)"'
check "recorded tree" "$(run 'verify_reuse tiered "$(verify_key)"')" "reused: this tree already passed verify (tiered); VERIFY_FORCE=1 runs it again"
check "tiered record skips no full run" "$(run 'verify_reuse full "$(verify_key)"; echo $?')" 1
check "VERIFY_FORCE" "$(VERIFY_FORCE=1 run 'verify_reuse tiered "$(verify_key)"; echo $?')" 1

echo two >>"$repo/a"
check "edited tracked file" "$(run 'verify_reuse tiered "$(verify_key)"; echo $?')" 1
run 'verify_finish tiered 0 "$(verify_key)"'
echo new >"$repo/untracked"
check "new untracked file" "$(run 'verify_reuse tiered "$(verify_key)"; echo $?')" 1
rm "$repo/untracked"
check "tree back to a recorded one" "$(run 'verify_reuse tiered "$(verify_key)"' | cut -c1-6)" reused

# A full pass covers the tiered tier, and a commit message other than the recorded ones does not reuse.
run 'verify_finish full 0 "$(verify_key)"'
check "full record covers tiered" "$(run 'verify_reuse tiered "$(verify_key)"' | cut -c1-6)" reused
git -C "$repo" checkout -q -b feature
git -C "$repo" commit -q --allow-empty -m "feat: x"
check "new commit message" "$(run 'verify_reuse tiered "$(verify_key)"; echo $?')" 1

# A red run is never recorded, and a tree that cannot be keyed is neither reused nor recorded.
git -C "$repo" commit -q --allow-empty -m "feat: y"
run 'verify_finish tiered 1 "$(verify_key)"'
check "red run not recorded" "$(run 'verify_reuse tiered "$(verify_key)"; echo $?')" 1
run 'verify_finish tiered 0 "$(verify_key)"'
check "green run recorded" "$(run 'verify_reuse tiered "$(verify_key)"' | cut -c1-6)" reused
check "green run recorded silently" "$(run 'verify_finish tiered 0 "$(verify_key)"')" ""
# The key is taken before the first step; a tree edited during the run was not what the later steps
# tested, so neither the edited tree nor the one the run started from is recorded.
git -C "$repo" commit -q --allow-empty -m "feat: z"
key=$(run 'verify_key')
echo three >>"$repo/a"
check "edit during the run is named" "$(run "verify_finish tiered 0 $key")" "not recorded: the tree changed during the run"
check "tree edited during the run" "$(run 'verify_reuse tiered "$(verify_key)"; echo $?')" 1
sed -i '$d' "$repo/a"
check "tree the run started from" "$(run 'verify_reuse tiered "$(verify_key)"; echo $?')" 1
check "no key, no record" "$(run 'verify_finish tiered 0 ""; echo $?; ls -A "$(verify_record_dir)" | grep -c "^\.tiered$"')" "0
0"
key_line=$(grep -n -m1 '^key=$(verify_key)' scripts/verify.sh | cut -d: -f1)
first_step=$(grep -n -m1 '^step ' scripts/verify.sh | cut -d: -f1)
check "verify.sh keys the tree before the first step" "$([ -n "$key_line" ] && [ "$key_line" -lt "$first_step" ] && echo yes)" yes
check "verify.sh records the key it started from" "$(grep -c '^verify_finish "$mode" "$failed" "$key"$' scripts/verify.sh)" 1
# A moved base changes which tests --changed picks, so the record does not outlive it.
git -C "$repo" branch -f main "$(git -C "$repo" commit-tree -m moved -p main "$(git -C "$repo" rev-parse 'main^{tree}')")"
check "moved base" "$(run 'verify_reuse tiered "$(verify_key)"; echo $?')" 1
nogit="$work/nogit"
mkdir "$nogit"
check "unkeyable tree: no reuse" "$(cd "$nogit" && bash -c "source '$root/scripts/verify-tiers.sh'; verify_reuse tiered \"\$(verify_key)\" 2>/dev/null; echo \$?")" 1
check "unkeyable tree: no record" "$(cd "$nogit" && bash -c "source '$root/scripts/verify-tiers.sh'; verify_finish tiered 0 \"\$(verify_key)\" 2>/dev/null; echo \$?; ls -A")" "0"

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
# The ports lock is one per host: it keeps two worktrees from choosing the same still-silent port.
check "ports lock is host-wide" "$(cd "$work/w1" && env -u HONEYCOMB_E2E_PORTS_LOCK bash -c "source '$root/scripts/verify-steps.sh'; e2e_ports_lock_path")" /tmp/honeycomb-e2e-ports.lock
check "HONEYCOMB_E2E_PORTS_LOCK wins" "$(HONEYCOMB_E2E_PORTS_LOCK=/y bash -c 'source scripts/verify-steps.sh; e2e_ports_lock_path')" /y

exit $failed
