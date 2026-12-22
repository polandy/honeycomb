#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Test for scripts/e2e-runner.sh: both shards run side by side, a red one names itself, and no failure path leaves a process or a container.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
failed=0
check() {
  if [ "$2" != "$3" ]; then
    echo "FAIL $1: want '$2' got '$3'"
    failed=1
  fi
}

# Four shards on two runners; shard 1 has a.spec and c.spec, shard 2 b.spec, shard 3 d.spec, shard 4 nothing.
mkdir "$work/bin" "$work/e2e" "$work/empty"
for name in a b c d; do touch "$work/e2e/$name.spec.ts"; done
printf '%s\n' "1 5 $work/e2e/a.spec.ts" "1 5 $work/e2e/c.spec.ts" "2 5 $work/e2e/b.spec.ts" "3 5 $work/e2e/d.spec.ts" >"$work/shards.txt"
mkfifo "$work/ready"

# The fake Playwright starts a labelled container as e2e-server.sh does, then acts as $<first spec>_does says.
cat >"$work/bin/playwright" <<'STUB'
#!/usr/bin/env bash
name=$(basename "$2" .spec.ts)
echo "$HONEYCOMB_E2E_PORT $*" >>"$WORK/runs"
echo "$$" >>"$WORK/pids"
echo "box$HONEYCOMB_E2E_PORT $HONEYCOMB_E2E_OWNER" >>"$WORK/containers"
does=${name}_does
case ${!does-} in
  hands) echo go >"$WORK/ready"; echo "::notice::1 passed"; echo "  ✓ 1 [desktop] › tests/e2e/$name.spec.ts:1:1 › t (2s)" ;;
  waits) read -r <"$WORK/ready"; echo "$name went on" ;;
  red) echo "  1) [desktop] › tests/e2e/$name.spec.ts:7:1 › breaks"; echo go >"$WORK/ready"; exit 1 ;;
  no-server)
    read -r <"$WORK/ready"
    echo "[WebServer] no registry serves the image" >&2
    echo "Error: Process from config.webServer was not able to start. Exit code: 1"
    exit 1 ;;
  hangs | ignores) exec node "$WORK/bin/hang.cjs" "$name" "${!does}" ;;
esac
STUB
# Like Playwright it is a Node process: a bash trap can miss a signal that comes just before its wait.
cat >"$work/bin/hang.cjs" <<'STUB'
const { appendFileSync, writeFileSync } = require('node:fs')
const [name, does] = process.argv.slice(2)
process.on('SIGINT', () => {
	if (does === 'ignores') return
	appendFileSync(`${process.env.WORK}/signals`, `${name} interrupted\n`)
	process.exit(130)
})
setInterval(() => {}, 1 << 30)
writeFileSync(`${process.env.WORK}/ready`, 'go\n')
STUB
cat >"$work/bin/docker" <<'STUB'
#!/usr/bin/env bash
case $1 in
  ps) cat "$WORK/containers" ;;
  rm) [ -n "${DOCKER_KEEPS-}" ] || sed -i "/^${*: -1} /d" "$WORK/containers" ;;
esac
[ "$1" != rm ] || [ -z "${DOCKER_KEEPS-}" ]
STUB
# One poll lasts until every fake Playwright is gone, so stopping them never guesses a time.
printf '#!/usr/bin/env bash\nwhile read -r pid; do tail --pid="$pid" -s 0.1 -f /dev/null; done <"$WORK/pids"\n' >"$work/bin/poll"
printf '#!/usr/bin/env bash\ngrep -qxF -- "$1" "$WORK/busy"\n' >"$work/bin/busy"
chmod +x "$work/bin/"*
export WORK="$work" PATH="$work/bin:$PATH" E2E_PLAYWRIGHT="$work/bin/playwright" SHARD_COUNT=4 E2E_DIR="$work/e2e" SHARDS_FILE="$work/shards.txt" \
  HONEYCOMB_E2E_PORTS_LOCK="$work/ports.lock" VERIFY_PORT_BUSY="$work/bin/busy" VERIFY_PORT_ANSWERS=true VERIFY_POLL="$work/bin/poll" TMPDIR="$work"
unset HONEYCOMB_E2E_PORT HONEYCOMB_E2E_OWNER

reset() {
  : >"$work/runs"
  : >"$work/pids"
  : >"$work/signals"
  : >"$work/busy"
  echo "other 1@elsewhere" >"$work/containers"
}
# Runs the script with the given environment and arguments; the hang guard fails shards that run one after the other.
run() {
  reset
  out=$(timeout -k 5 30 env "$@" 2>&1)
  status=$?
}
has() { grep -qxF -- "$1" <<<"$out" && echo yes || echo no; }
alive() { while read -r pid; do ps -o stat= -p "$pid" | grep -v Z; done <"$work/pids"; }
clean() {
  check "$1-no-container-left" "other 1@elsewhere" "$(cat "$work/containers")"
  check "$1-no-process-left" "" "$(alive)"
  check "$1-no-scratch-left" "" "$(find "$work" -mindepth 1 -maxdepth 1 -name 'tmp.*')"
}

# Shard 1 goes on only once shard 2 has started, each on its own port with its own specs.
run a_does=waits b_does=hands scripts/e2e-runner.sh 1/2
check green-status 0 "$status"
check green-runs "8180 test $work/e2e/a.spec.ts $work/e2e/c.spec.ts
8181 test $work/e2e/b.spec.ts" "$(sort "$work/runs")"
check green-line-prefixed yes "$(has "[shard 2/4]   ✓ 1 [desktop] › tests/e2e/b.spec.ts:1:1 › t (2s)")"
check green-command-stays-bare yes "$(has "::notice::1 passed")"
check green-other-shard-prefixed yes "$(has "[shard 1/4] a went on")"
check green-results 2 "$(grep -cE '^shard [12]/4: passed \([0-9]+s\)$' <<<"$out")"
clean green

# A red shard is named with its test; the other one still runs to its end.
run a_does=waits b_does=red scripts/e2e-runner.sh 1/2
check red-status 1 "$status"
check red-names-test yes "$(has "[shard 2/4]   1) [desktop] › tests/e2e/b.spec.ts:7:1 › breaks")"
check red-names-shard 1 "$(grep -cE '^shard 2/4: FAILED \([0-9]+s\)$' <<<"$out")"
check red-other-finishes 1 "$(grep -cE '^shard 1/4: passed \([0-9]+s\)$' <<<"$out")"
clean red

# A Nextcloud that does not start fails the runner with the server's message and stops the other shard.
run a_does=no-server b_does=hangs scripts/e2e-runner.sh 1/2
check server-status 1 "$status"
check server-message yes "$(has "[shard 1/4] [WebServer] no registry serves the image")"
check server-names-shard 1 "$(grep -cE '^shard 1/4: FAILED \([0-9]+s\): its Nextcloud did not start$' <<<"$out")"
check server-stops-other 1 "$(grep -cE '^shard 2/4: stopped \([0-9]+s\)$' <<<"$out")"
check server-interrupts-other "b interrupted" "$(cat "$work/signals")"
clean server

# A process that ignores the interrupt is killed after the polls.
run VERIFY_POLL=: a_does=no-server b_does=ignores scripts/e2e-runner.sh 1/2
check stubborn-status 1 "$status"
check stubborn-stopped 1 "$(grep -cE '^shard 2/4: stopped \([0-9]+s\)$' <<<"$out")"
clean stubborn

# A cancelled job stops both shards and removes both containers.
for signal in "INT 130" "TERM 143" "HUP 129"; do
  reset
  # A background job, or a caller that is one, would hand the runner an ignored SIGINT.
  env --default-signal=INT a_does=hangs b_does=hangs scripts/e2e-runner.sh 1/2 >"$work/out" 2>&1 &
  runner=$!
  # One open end for both lines: a reopened FIFO could drop the second.
  exec 5<>"$work/ready"
  read -r -t 30 <&5
  read -r -t 30 <&5
  exec 5>&-
  kill "-${signal% *}" "$runner"
  wait "$runner"
  check "cancel-status-$signal" "${signal#* }" "$?"
  check "cancel-interrupts-both-$signal" "a interrupted
b interrupted" "$(sort "$work/signals")"
  clean "cancel-$signal"
done

# A container that cannot be removed turns a green run red.
run DOCKER_KEEPS=1 a_does=waits b_does=hands scripts/e2e-runner.sh 1/2
check left-behind-status 1 "$status"

# An empty shard starts nothing; without its guard Playwright would run the whole suite.
run scripts/e2e-runner.sh 2/2
check empty-status 0 "$status"
check empty-runs "8180 test $work/e2e/d.spec.ts" "$(cat "$work/runs")"
check empty-named yes "$(has "shard 4/4: no spec file")"

# Busy ports are passed over, and no free port starts nothing.
reset
echo 8180 >"$work/busy"
timeout -k 5 30 env a_does=waits b_does=hands scripts/e2e-runner.sh 1/2 >/dev/null 2>&1
check busy-port-passed-over "8181
8182" "$(cut -d' ' -f1 "$work/runs" | sort)"
reset
seq 8180 8300 >"$work/busy"
timeout -k 5 30 scripts/e2e-runner.sh 1/2 >/dev/null 2>&1
check no-port "1 " "$? $(cat "$work/runs")"

# A runner that does not exist, or a listing that cannot be computed, starts nothing.
run scripts/e2e-runner.sh 3/2
check bad-runner "2 runner '3/2' is not 1/2 to 2/2" "$status $out"
run scripts/e2e-runner.sh
check no-runner "2 runner '' is not 1/2 to 2/2" "$status $out"
run E2E_DIR="$work/empty" scripts/e2e-runner.sh 1/2
check no-listing "1 no spec files under $work/empty" "$status $out"
check no-listing-starts-nothing "" "$(cat "$work/runs")"

# The specs of both shards, for the WebKit detection.
run scripts/e2e-runner.sh --list 1/2
check list-both-shards "$work/e2e/a.spec.ts
$work/e2e/c.spec.ts
$work/e2e/b.spec.ts" "$out"
check list-starts-nothing "" "$(cat "$work/runs")"

exit "$failed"
