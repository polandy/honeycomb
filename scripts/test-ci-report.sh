#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/ci-report.sh: failed step name in, root-cause label out; seconds in, percentiles out.
set -uo pipefail
cd "$(dirname "$0")" || exit 1

failed=0
check() {
  local name=$1 want=$2 got=$3
  if [ "$got" != "$want" ]; then
    echo "FAIL $name: want '$want' got '$got'"
    failed=1
  fi
}

label() { printf '%s\n' "$1" | ./ci-report.sh --label; }
check playwright-test "e2e-test" "$(label 'Run npx playwright test --shard=1/5')"
check npm-ci "dependency-install" "$(label 'Run npm ci')"
check webkit-install "environment" "$(label 'Run if compgen -G "$HOME/webkit-debs/*.deb" > /dev/null; then')"
check chromium-install "environment" "$(label 'Run npx playwright install chromium')"
check image-load "environment" "$(label 'Run scripts/e2e-image.sh')"
check checkout "environment" "$(label 'Run actions/checkout@v7')"
check psalm "code" "$(label 'Run vendor/bin/psalm --no-cache')"
check unknown "code" "$(label 'Run something new')"
check no-step "cancelled" "$(label '')"

# A job is counted by how its run split the e2e; other jobs are dropped.
check e2e-job-splits "16 shards
8 runners" "$(printf '%s\n' 'Build and e2e on the newest Nextcloud, shard 3/16' 'Build and e2e on the oldest Nextcloud, runner 1/8' 'CI gate' | ./ci-report.sh --split)"
check e2e-step-name "e2e-test" "$(label 'Run playwright test on both shards of the runner')"

stats() { if [ $# -eq 0 ]; then : | ./ci-report.sh --stats; else printf '%s\n' "$@" | ./ci-report.sh --stats; fi; }
check stats-one "n=1 min=7 p50=7 p90=7 max=7" "$(stats 7)"
check stats-ten "n=10 min=1 p50=5 p90=9 max=10" "$(stats 10 9 8 7 6 5 4 3 2 1)"
check stats-none "n=0" "$(stats)"

# The two summary jobs are red because another job is, so they add no cause of their own.
work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
cat >"$work/gh" <<'FAKE'
#!/usr/bin/env bash
case "$*" in
  "repo view"*) echo o/r ;;
  "run list"*) echo '[{"databaseId":5,"conclusion":"failure"}]' ;;
  *runs/5/jobs*)
    jq -r "${*: -1}" <<<'{"jobs":[{"name":"PHP 8.3","conclusion":"failure","steps":[{"name":"Run npm ci","conclusion":"failure"}]},
      {"name":"CI gate","conclusion":"failure","steps":[{"name":"Run echo","conclusion":"failure"}]},
      {"name":"full set","conclusion":"failure","steps":[{"name":"Run scripts/ci-full-set.sh","conclusion":"failure"}]}]}' ;;
esac
FAKE
chmod +x "$work/gh"
check summary-jobs-are-no-cause "  dependency-install: 1 run(s)" "$(PATH="$work:$PATH" ./ci-report.sh 1 | grep 'run(s)')"

exit "$failed"
