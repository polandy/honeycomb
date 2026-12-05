#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/check-pr-title.sh and the local scripts/check-pr-message.sh: both must reject what CI rejects.
set -uo pipefail
cd "$(dirname "$0")" || exit 1

failed=0
expect() {
  local want=$1 title=$2 got
  if PULL_REQUEST_TITLE=$title ./check-pr-title.sh >/dev/null 2>&1; then got=pass; else got=fail; fi
  if [ "$got" != "$want" ]; then
    echo "FAIL '$title': want $want got $got"
    failed=1
  fi
}

expect pass 'feat(pairing): match RAW and JPEG case-insensitively'
expect pass 'fix!: drop the old format'
expect fail 'Add a thing'
expect fail 'feat: '
expect fail 'feat(Grid): uppercase scope'
expect fail 'feat(grid): ends with a full stop.'
expect fail 'feature(grid): unknown type'
expect fail "feat: $(printf 'x%.0s' {1..101})"
expect fail ''

# The local runner judges a branch's first commit subject with the same script.
work=$(mktemp -d)
trap 'rm -rf "$work" "$work.msg"' EXIT
git -C "$work" init -q -b main
git -C "$work" -c user.name=t -c user.email=t@t commit -q --allow-empty -m 'chore: base'
git -C "$work" update-ref refs/remotes/origin/main HEAD
git -C "$work" checkout -q -b topic
git -C "$work" -c user.name=t -c user.email=t@t commit -q --allow-empty -m 'Add a thing'
if (cd "$work" && "$OLDPWD/check-pr-message.sh") >/dev/null 2>&1; then
  echo "FAIL check-pr-message.sh accepted a non-conventional first commit"
  failed=1
fi
git -C "$work" -c user.name=t -c user.email=t@t commit -q --allow-empty --amend -m 'feat(grid): a thing' -m 'Adds a thing so the grid has one.'
if ! (cd "$work" && "$OLDPWD/check-pr-message.sh") >/dev/null 2>&1; then
  echo "FAIL check-pr-message.sh rejected a conventional first commit"
  failed=1
fi
# The description half: a first commit without a body fails the same run.
git -C "$work" -c user.name=t -c user.email=t@t commit -q --allow-empty --amend -m 'feat(grid): a thing'
if (cd "$work" && "$OLDPWD/check-pr-message.sh") >/dev/null 2>&1; then
  echo "FAIL check-pr-message.sh accepted a commit without a body"
  failed=1
fi
git -C "$work" -c user.name=t -c user.email=t@t commit -q --allow-empty --amend -m 'feat(grid): a thing' -m 'Adds a thing so the grid has one.'
# A later commit's output beyond the pipe buffer must not end the first-subject read by SIGPIPE.
printf 'chore: %0100000d\n\nWhy: pads the log.\n' 0 >"$work.msg"
git -C "$work" -c user.name=t -c user.email=t@t commit -q --allow-empty -F "$work.msg"
if ! (cd "$work" && "$OLDPWD/check-pr-message.sh") >/dev/null 2>&1; then
  echo "FAIL check-pr-message.sh failed on a branch whose log outgrows the pipe buffer"
  failed=1
fi
git -C "$work" reset -q --hard HEAD~1

# The trailer half: behaviour code without a spec or a Spec-Unchanged trailer fails, with the trailer it passes.
mkdir -p "$work/src"
echo x >"$work/src/a.ts"
git -C "$work" add src/a.ts
git -C "$work" -c user.name=t -c user.email=t@t commit -q -m 'feat(grid): change behaviour' -m 'Changes what the grid does.'
if (cd "$work" && "$OLDPWD/check-pr-message.sh") >/dev/null 2>&1; then
  echo "FAIL check-pr-message.sh accepted behaviour code without a spec or trailer"
  failed=1
fi
git -C "$work" -c user.name=t -c user.email=t@t commit -q --amend -m 'feat(grid): change behaviour' -m 'Changes what the grid does.' -m 'Spec-Unchanged: test fixture'
if ! (cd "$work" && "$OLDPWD/check-pr-message.sh") >/dev/null 2>&1; then
  echo "FAIL check-pr-message.sh rejected behaviour code with a Spec-Unchanged trailer"
  failed=1
fi

# PR-number mode reads the pull request's own head branch, so a release pull request stays exempt.
mkdir -p "$work/bin"
cat >"$work/bin/gh" <<'STUB'
#!/usr/bin/env bash
case "$*" in
  *"--json title"*) echo 'chore(main): release 1.2.3' ;;
  *"--json body"*) echo 'release notes' ;;
  *"--json headRefName"*) echo "$STUB_HEAD_REF" ;;
  *"pr diff"*) echo src/a.ts ;;
esac
STUB
chmod +x "$work/bin/gh"
pr_mode() { (cd "$work" && PATH="$work/bin:$PATH" STUB_HEAD_REF=$1 "$OLDPWD/check-pr-message.sh" 7) >/dev/null 2>&1; }
if ! pr_mode release-please--branches--main--components--honeycomb; then
  echo "FAIL check-pr-message.sh <pr> did not exempt a release pull request"
  failed=1
fi
if pr_mode feat/other; then
  echo "FAIL check-pr-message.sh <pr> accepted behaviour code without a trailer"
  failed=1
fi
exit $failed
