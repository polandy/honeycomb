#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Test for the port choice in scripts/verify-steps.sh: free ports, the valid range and the host-wide ports lock.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
failed=0
# A caller may export its own e2e port; each case here starts from none.
unset HONEYCOMB_E2E_PORT HONEYCOMB_E2E_OLDEST_PORT

# Fakes: a port is busy when listed, a process alive when listed, and each clock reading is four seconds later.
cat >"$work/alive.sh" <<'STUB'
#!/usr/bin/env bash
grep -qxF -- "$1" "$ALIVE_PIDS"
STUB
cat >"$work/busy.sh" <<'STUB'
#!/usr/bin/env bash
echo "$1" >>"$PORT_CHECKS"
grep -qxF -- "$1" "$BUSY_PORTS"
STUB
cat >"$work/step-clock.sh" <<'CLOCK'
#!/usr/bin/env bash
read -r now <"$1"
echo $((now + 1)) >"$1"
echo $((now * 4))
CLOCK
chmod +x "$work/alive.sh" "$work/busy.sh" "$work/step-clock.sh"
: >"$work/alive"
export ALIVE_PIDS="$work/alive" VERIFY_PROCESS_ALIVE="$work/alive.sh" VERIFY_PORT_BUSY="$work/busy.sh"

# A busy port, or one whose stub port is busy, is passed over at once, and two runs never share a port.
# No port answers, and the chooser is never alive, so its holder lets the ports lock go at once; `wait` sees it go.
# A poll reports itself on one FIFO and waits for the test's tick on another, so the test never guesses its timing.
cat >"$work/answers.sh" <<'STUB'
#!/usr/bin/env bash
grep -qxF -- "$1" "$ANSWERING_PORTS"
STUB
cat >"$work/poll.sh" <<'STUB'
#!/usr/bin/env bash
echo polled >"$POLL_OUT"
read -r <"$POLL_IN"
STUB
chmod +x "$work/answers.sh" "$work/poll.sh"
: >"$work/answering"
export HONEYCOMB_E2E_PORTS_LOCK="$work/ports.lock" VERIFY_PORT_ANSWERS="$work/answers.sh" VERIFY_POLL="$work/poll.sh" \
  ANSWERING_PORTS="$work/answering" POLL_IN="$work/poll-in"
choose() {
  : >"$work/checks"
  printf '%s\n' "$@" >"$work/busy-ports"
  PORT_CHECKS="$work/checks" BUSY_PORTS="$work/busy-ports" timeout 30 env -u HONEYCOMB_E2E_PORT \
    -u HONEYCOMB_E2E_OLDEST_PORT bash -c 'source scripts/e2e-names.sh
      source scripts/verify-steps.sh
      e2e_ports_choose full 2>/dev/null || exit 1
      echo "$HONEYCOMB_E2E_PORT $HONEYCOMB_E2E_OLDEST_PORT"; wait'
}
expect_ports() {
  local want=$1 checks=$2 got
  shift 2
  got=$(choose "$@")
  if [ "$got" != "$want" ] || [ "$(paste -sd' ' "$work/checks")" != "$checks" ]; then
    echo "FAIL busy ports $* must give '$want' after checking '$checks'; got '$got' after:"
    paste -sd' ' "$work/checks"
    failed=1
  fi
}
expect_ports "8180 9180" "8180 18180 9180 19180"
expect_ports "8182 9182" "8180 8181 8182 18182 9182 19182" 8180 8181
expect_ports "8181 9181" "8180 18180 8181 18181 9181 19181" 18180
expect_ports "8180 9181" "8180 18180 9180 19180 9181 19181" 19180
expect_ports "8190 9190" "$(seq -s' ' 8180 8190) 18190 9190 19190" $(seq 8180 8189)
if choose $(seq 8180 8279) >/dev/null; then
  echo "FAIL no free port in the search range must fail the choice"
  failed=1
fi
range_got=$(bash -c 'source scripts/e2e-names.sh; source scripts/verify-steps.sh; e2e_free_port 55536' 2>&1)
if [ $? -eq 0 ] || [[ $range_got != *55535* ]]; then
  echo "FAIL a port whose stub port passes 65535 must fail the choice and name the last valid port; got '$range_got'"
  failed=1
fi
tiered_got=$(PORT_CHECKS="$work/checks" BUSY_PORTS=/dev/null timeout 30 env -u HONEYCOMB_E2E_PORT -u HONEYCOMB_E2E_OLDEST_PORT \
  bash -c 'source scripts/e2e-names.sh; source scripts/verify-steps.sh; e2e_ports_choose tiered; echo "$HONEYCOMB_E2E_PORT ${HONEYCOMB_E2E_OLDEST_PORT:-none}"; wait')
if [ "$tiered_got" != "8180 none" ]; then
  echo "FAIL the tiered run chooses the e2e port only; got '$tiered_got'"
  failed=1
fi

# Apache answers only after the install, so the ports lock is held from the choice until every chosen
# Nextcloud answers; a second chooser waits, then takes other ports. The hold ends when the chooser dies.
# The test holds every pipe open, so nothing blocks on opening one or dies writing to it; a chooser that ends says so.
mkfifo "$work/poll-in" "$work/events" "$work/chooser-a" "$work/chooser-a.out"
exec 4<>"$work/poll-in" 5<>"$work/events" 6<>"$work/chooser-a.out" 7<>"$work/chooser-a"
export POLL_OUT="$work/events"
hold_failed() {
  echo "FAIL two choosers must take turns and different ports while the first Nextcloud is silent; want '$1', got '$2'"
  exit 1
}
# Turns a hang into a red that says what was waited for; far above what a busy host needs, and no check passes by it.
hold_limit=60
hold_read() {
  read -r -t "$hold_limit" got <&"$1" || hold_failed "$2" "nothing within ${hold_limit}s"
}
hold_expect() {
  local got
  hold_read "$1" "$2"
  [ "$got" = "$2" ] || hold_failed "$2" "$got"
}
: >"$work/busy-ports"
export BUSY_PORTS="$work/busy-ports" PORT_CHECKS="$work/checks"
{
  bash -c 'echo $$ >>"$ALIVE_PIDS"; source scripts/e2e-names.sh; source scripts/verify-steps.sh
    e2e_ports_choose full; echo "$HONEYCOMB_E2E_PORT $HONEYCOMB_E2E_OLDEST_PORT"; read -r <"$1"; wait' _ "$work/chooser-a" \
    >"$work/chooser-a.out"
  status=$?
  # After a failure the work folder may be gone by now.
  { echo "chooser A ended with status $status" | tee "$work/events" >"$work/chooser-a.out"; } 2>/dev/null
} 4>&- 5>&- 6>&- 7>&- &
hold_expect 6 "8180 9180"
flock -n "$HONEYCOMB_E2E_PORTS_LOCK" true && hold_failed "a held ports lock" "lock free before the ports answer"
echo 0 >"$work/ticks"
{
  VERIFY_CLOCK="$work/step-clock.sh $work/ticks" bash -c 'echo $$ >>"$ALIVE_PIDS"; source scripts/e2e-names.sh; source scripts/verify-steps.sh
    flock() { [ "$1" = -n ] || echo "blocking on the ports lock"; command flock "$@"; }
    e2e_ports_choose full; echo "$HONEYCOMB_E2E_PORT $HONEYCOMB_E2E_OLDEST_PORT"; wait' 2>/dev/null
  echo "chooser B ended with status $?"
} >"$work/events" 4>&- 5>&- 6>&- 7>&- &
# A tick comes only once the second chooser blocks on the lock and the holder is polling, in any order.
want="blocking on the ports lock+polled+waiting for the ports lock ($HONEYCOMB_E2E_PORTS_LOCK)"
seen=
for _ in 1 2 3; do
  hold_read 5 "$want"
  seen+=$got$'\n'
done
seen=$(printf '%s' "$seen" | LC_ALL=C sort | paste -sd'+')
[ "$seen" = "$want" ] || hold_failed "$want" "$seen"
printf '%s\n' 8180 18180 9180 19180 >"$work/busy-ports"
# The holder polls on while no port answers, and while only the first one does.
echo tick >&4
hold_expect 5 polled
echo 8180 >"$work/answering"
echo tick >&4
hold_expect 5 polled
echo 9180 >>"$work/answering"
echo tick >&4
hold_expect 5 "got the ports lock after 4s"
# B stays alive, so its holder polls too; both its ports answer at one tick, which must end the hold without another poll.
want="8181 9181+polled"
hold_read 5 "$want"
seen=$got$'\n'
hold_read 5 "$want"
seen=$(printf '%s' "$seen$got" | LC_ALL=C sort | paste -sd'+')
[ "$seen" = "$want" ] || hold_failed "$want" "$seen"
printf '%s\n' 8181 9181 >>"$work/answering"
echo tick >&4
hold_expect 5 "chooser B ended with status 0"
echo >&7
hold_expect 5 "chooser A ended with status 0"
# C is not listed as alive and none of its ports answers: its holder must end without a poll.
: >"$work/answering"
{
  bash -c 'source scripts/e2e-names.sh; source scripts/verify-steps.sh; e2e_ports_choose full; wait' 2>/dev/null
  echo "chooser C ended with status $?"
} >"$work/events" 4>&- 5>&- 6>&- 7>&- &
hold_expect 5 "chooser C ended with status 0"
wait
exec 4>&- 5>&- 6>&- 7>&-
if ! flock -w 10 "$HONEYCOMB_E2E_PORTS_LOCK" true; then
  echo "FAIL the ports lock must be released once the chooser is gone"
  failed=1
fi

# The e2e steps run on the chosen ports: both matrices in the full tier, the one e2e in the tiered one;
# without a free port no step starts and the stage fails instead of expanding an unset port.
# The two matrices run in parallel, so their log is compared sorted.
mkdir "$work/bin"
printf '#!/usr/bin/env bash\necho "$HONEYCOMB_E2E_PORT ${HONEYCOMB_E2E_NEXTCLOUD:-} $*" >>"$NPX_LOG"\n' >"$work/bin/npx"
chmod +x "$work/bin/npx"
printf '%s\n' 8180 9180 >"$work/answering"
steps() {
  : >"$work/npx.log"
  printf '%s\n' "$1" >"$work/busy-ports"
  shift
  PATH="$work/bin:$PATH" NPX_LOG="$work/npx.log" VERIFY_CLOCK="echo 0" timeout 30 env -u HONEYCOMB_E2E_PORT \
    -u HONEYCOMB_E2E_OLDEST_PORT bash -c 'source scripts/e2e-names.sh; source scripts/verify-steps.sh
      e2e_steps "$@"; parallel_wait; wait; echo "failed=$failed"' _ "$@" 2>/dev/null
}
expect_steps() {
  local want_out=$1 want_npx=$2 got
  shift 2
  got=$(steps "$@")
  if [ "$got" != "$want_out" ] || [ "$(sort "$work/npx.log")" != "$want_npx" ]; then
    echo "FAIL e2e_steps $2 with $(wc -l <"$work/busy-ports") busy ports must print '$want_out' and run '$want_npx'; got '$got' and:"
    cat "$work/npx.log"
    failed=1
  fi
}
expect_steps "ok   e2e (0s)
ok   e2e oldest (0s)
failed=0" "8180  playwright test
9180 oldest playwright test" "" full
expect_steps "ok   e2e (0s)
failed=0" "8180  playwright test --only-changed=origin/main" "" tiered --only-changed=origin/main
expect_steps "FAIL e2e (no free port)
failed=1" "" "$(seq 8180 8279)" full

# verify.sh runs the e2e steps under the slot, after the other steps of the tier.
line_of() { grep -n -m1 -- "^$1" scripts/verify.sh | cut -d: -f1; }
take=$(line_of e2e_slot_take) e2e=$(line_of ' *e2e_steps ') release=$(line_of e2e_slot_release)
if ! [ -n "$take" ] || ! [ -n "$e2e" ] || ! [ -n "$release" ] || [ "$take" -gt "$e2e" ] || [ "$e2e" -gt "$release" ]; then
  echo "FAIL verify.sh must run the e2e steps for the tier between taking and releasing the slot: $take $e2e $release"
  failed=1
fi

exit $failed
