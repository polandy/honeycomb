#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Test for scripts/verify-steps.sh: result lines, parallel order, the e2e slot, the ports lock, ports and orphan removal.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT

# A fake clock: each reading returns the next second from the list, so no test waits.
cat >"$work/clock.sh" <<'CLOCK'
#!/usr/bin/env bash
ticks=$1
read -r now <"$ticks"
echo $((now + 1)) >"$ticks"
case $now in
  0) echo 100 ;; 1) echo 100 ;; 2) echo 107 ;; 3) echo 107 ;; 4) echo 109 ;; 5) echo 150 ;; *) echo 200 ;;
esac
CLOCK
chmod +x "$work/clock.sh"
echo 0 >"$work/ticks"

got=$(
  VERIFY_CLOCK="$work/clock.sh $work/ticks"
  export VERIFY_CLOCK
  source scripts/verify-steps.sh
  step good true
  step bad sh -c 'echo boom-output; exit 1'
  verify_total
  exit $failed
)
status=$?

failed=0
expect() {
  if ! grep -qxF -- "$1" <<<"$got"; then
    echo "FAIL missing line '$1' in:"
    echo "$got"
    failed=1
  fi
}

expect "ok   good (7s)"
expect "FAIL bad (2s)"
expect "boom-output"
expect "total 50s"
if [ "$status" -ne 1 ]; then
  echo "FAIL a failing step must make the caller exit 1, got $status"
  failed=1
fi

# The first step passes only if the second runs at the same time; the hang guard fails a sequential run.
mkfifo "$work/handoff"
parallel_got=$(
  VERIFY_CLOCK="echo 0"
  export VERIFY_CLOCK
  source scripts/verify-steps.sh
  parallel_step waits timeout 30 cat "$work/handoff"
  parallel_step hands timeout 30 sh -c "echo handed >'$work/handoff'"
  parallel_step broken sh -c 'echo broken-output; exit 3'
  parallel_wait
  step after true
  exit $failed
)
parallel_status=$?
parallel_want="ok   waits (0s)
ok   hands (0s)
FAIL broken (0s)
broken-output
ok   after (0s)"
if [ "$parallel_got" != "$parallel_want" ]; then
  echo "FAIL parallel steps must print in start order with the failing output; got:"
  echo "$parallel_got"
  failed=1
fi
if [ "$parallel_status" -ne 1 ]; then
  echo "FAIL a failing parallel step must make the caller exit 1, got $parallel_status"
  failed=1
fi

# A free e2e slot is taken silently and held until released.
export HONEYCOMB_E2E_LOCK="$work/e2e.lock"
free_got=$(
  VERIFY_CLOCK="echo 0"
  source scripts/verify-steps.sh
  e2e_slot_take
  flock -n "$HONEYCOMB_E2E_LOCK" true && echo "slot not held"
  e2e_slot_release
  flock -n "$HONEYCOMB_E2E_LOCK" true || echo "slot not released"
)
if [ -n "$free_got" ]; then
  echo "FAIL a free e2e slot must be taken silently and released; got:"
  echo "$free_got"
  failed=1
fi

# A busy slot prints the wait and its duration; the waiter goes on only after the holder lets go.
echo 0 >"$work/ticks"
cat >"$work/step-clock.sh" <<'CLOCK'
#!/usr/bin/env bash
read -r now <"$1"
echo $((now + 1)) >"$1"
echo $((now * 4))
CLOCK
chmod +x "$work/step-clock.sh"
mkfifo "$work/waiter"
exec 8>"$HONEYCOMB_E2E_LOCK"
flock 8
(
  VERIFY_CLOCK="$work/step-clock.sh $work/ticks"
  source scripts/verify-steps.sh
  e2e_slot_take
  cat "$work/released" 2>/dev/null || echo "went on while held"
) >"$work/waiter" &
waiter=$!
exec 7<"$work/waiter"
read -r waiting <&7
echo released >"$work/released"
flock -u 8
busy_got="$waiting
$(cat <&7)"
exec 7<&- 8>&-
wait "$waiter"
busy_want="waiting for the e2e slot ($HONEYCOMB_E2E_LOCK)
got the e2e slot after 4s
released"
if [ "$busy_got" != "$busy_want" ]; then
  echo "FAIL a busy e2e slot must be waited for with its duration; got:"
  echo "$busy_got"
  failed=1
fi

# A step's children never hold the e2e slot, so an orphaned child cannot block the next run.
inherit_got=$(
  VERIFY_CLOCK="echo 0"
  source scripts/verify-steps.sh
  e2e_slot_take
  step "fd 9 closed" sh -c 'if true >&9; then echo "fd 9 inherited"; exit 1; fi'
  parallel_step "fd 9 closed in parallel" sh -c 'if true >&9; then echo "fd 9 inherited"; exit 1; fi'
  parallel_wait
  e2e_slot_release
)
inherit_want="ok   fd 9 closed (0s)
ok   fd 9 closed in parallel (0s)"
if [ "$inherit_got" != "$inherit_want" ]; then
  echo "FAIL steps must not inherit the e2e slot's fd 9; got:"
  echo "$inherit_got"
  failed=1
fi

# Fakes: docker logs its arguments and lists $DOCKER_CONTAINERS; gone1 vanishes after the listing.
host=$(uname -n)
mkdir "$work/bin"
cat >"$work/bin/docker" <<'STUB'
#!/usr/bin/env bash
echo "$*" >>"$DOCKER_LOG"
[ "${*: -1}" = gone1 ] && exit 1
case $1 in
  ps) cat "$DOCKER_CONTAINERS" ;;
  inspect) echo "vol-${*: -1}" ;;
  rm) if [[ " $* " == *" --volumes "* ]] && [ -z "${DOCKER_KEEPS_VOLUMES:-}" ]; then sed -i "/^vol-${*: -1}\$/d" "$DOCKER_VOLUMES"; fi ;;
  volume) grep -qxF -- "${*: -1}" "$DOCKER_VOLUMES" ;;
esac
STUB
cat >"$work/alive.sh" <<'STUB'
#!/usr/bin/env bash
grep -qxF -- "$1" "$ALIVE_PIDS"
STUB
cat >"$work/busy.sh" <<'STUB'
#!/usr/bin/env bash
echo "$1" >>"$PORT_CHECKS"
grep -qxF -- "$1" "$BUSY_PORTS"
STUB
chmod +x "$work/bin/docker" "$work/alive.sh" "$work/busy.sh"
printf '%s\n' "dead1 41@$host" "live1 42@$host" "bare1 " "away1 41@elsewhere" "mine1 43@$host" >"$work/containers"
printf '%s\n' 42 43 >"$work/alive"
volumes() { sed 's/^\([^ ]*\).*/vol-\1/' "$work/containers" >"$work/volumes"; }
export PATH="$work/bin:$PATH" DOCKER_CONTAINERS="$work/containers" DOCKER_VOLUMES="$work/volumes" ALIVE_PIDS="$work/alive" \
  VERIFY_PROCESS_ALIVE="$work/alive.sh" VERIFY_PORT_BUSY="$work/busy.sh" HONEYCOMB_E2E_OWNER="43@$host"
removed() { grep '^rm ' "$work/$1.log"; }

# Only a labelled container on this host whose owner is gone is removed.
volumes
reap_got=$(DOCKER_LOG="$work/reap.log" bash -c 'source scripts/e2e-names.sh; source scripts/verify-steps.sh; e2e_reap_orphans')
if [ "$(removed reap)" != "rm --force --volumes dead1" ] || grep -qx vol-dead1 "$work/volumes" || [ "$reap_got" != "removed the orphaned e2e container dead1 (owner 41@$host)" ]; then
  echo "FAIL only the orphan dead1 must be removed; got '$reap_got' and:"
  cat "$work/reap.log"
  failed=1
fi

# This run's own containers go with their volumes at a normal end and on an abort alike.
for end in "exit 0" "kill -TERM \$BASHPID"; do
  : >"$work/end.log"
  volumes
  DOCKER_LOG="$work/end.log" bash -c "source scripts/e2e-names.sh; source scripts/verify-steps.sh; e2e_remove_on_exit; $end"
  if [ "$(removed end)" != "rm --force --volumes mine1" ] || grep -qx vol-mine1 "$work/volumes"; then
    echo "FAIL '$end' must remove only this run's container mine1; got:"
    cat "$work/end.log"
    failed=1
  fi
done

# A volume that outlives its container fails the removal and is named, so a leak never piles up unseen.
volumes
left_got=$(DOCKER_LOG="$work/left.log" DOCKER_KEEPS_VOLUMES=1 bash -c 'source scripts/e2e-names.sh; source scripts/verify-steps.sh; e2e_remove_own' 2>&1)
left_status=$?
if [ "$left_status" -eq 0 ] || [ "$left_got" != "the e2e container mine1 left its volume vol-mine1 behind" ]; then
  echo "FAIL a volume left behind must fail the removal and be named; got status $left_status and '$left_got'"
  failed=1
fi

# A container that vanished between the listing and its removal, as a --rm one does, left nothing behind.
printf '%s\n' "gone1 43@$host" "mine1 43@$host" >"$work/vanished"
volumes
vanished_got=$(DOCKER_LOG="$work/vanished.log" DOCKER_CONTAINERS="$work/vanished" bash -c 'source scripts/e2e-names.sh; source scripts/verify-steps.sh; e2e_remove_own' 2>&1)
vanished_status=$?
if [ "$vanished_status" -ne 0 ] || [ -n "$vanished_got" ] || grep -qx vol-mine1 "$work/volumes"; then
  echo "FAIL a vanished container must not fail the removal of the others; got status $vanished_status and '$vanished_got'"
  failed=1
fi

# A busy port, or one whose stub port is busy, is passed over at once, and two runs never share a port.
export HONEYCOMB_E2E_PORTS_LOCK="$work/ports.lock"
choose() {
  : >"$work/checks"
  printf '%s\n' "$@" >"$work/busy-ports"
  PORT_CHECKS="$work/checks" BUSY_PORTS="$work/busy-ports" timeout 30 env -u HONEYCOMB_E2E_PORT \
    -u HONEYCOMB_E2E_OLDEST_PORT bash -c 'source scripts/e2e-names.sh
      source scripts/verify-steps.sh
      e2e_ports_choose full 2>/dev/null || exit 1
      echo "$HONEYCOMB_E2E_PORT $HONEYCOMB_E2E_OLDEST_PORT"'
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
  bash -c 'source scripts/e2e-names.sh; source scripts/verify-steps.sh; e2e_ports_choose tiered; echo "$HONEYCOMB_E2E_PORT ${HONEYCOMB_E2E_OLDEST_PORT:-none}"')
if [ "$tiered_got" != "8180 none" ]; then
  echo "FAIL the tiered run chooses the e2e port only; got '$tiered_got'"
  failed=1
fi

# Apache answers only after the install, so the ports lock is held from the choice until every chosen
# Nextcloud answers; a second chooser waits, then takes other ports. The hold ends when the chooser dies.
cat >"$work/answers.sh" <<'STUB'
#!/usr/bin/env bash
grep -qxF -- "$1" "$ANSWERING_PORTS"
STUB
cat >"$work/poll.sh" <<'STUB'
#!/usr/bin/env bash
read -r <"$POLL_FIFO"
STUB
chmod +x "$work/answers.sh" "$work/poll.sh"
mkfifo "$work/poll" "$work/chooser-a"
: >"$work/answering"
: >"$work/busy-ports"
export VERIFY_PORT_ANSWERS="$work/answers.sh" VERIFY_POLL="$work/poll.sh" ANSWERING_PORTS="$work/answering" \
  POLL_FIFO="$work/poll" BUSY_PORTS="$work/busy-ports" PORT_CHECKS="$work/checks"
mkfifo "$work/chooser-a.out"
timeout 60 bash -c 'echo $$ >>"$ALIVE_PIDS"; source scripts/e2e-names.sh; source scripts/verify-steps.sh
  e2e_ports_choose full; echo "$HONEYCOMB_E2E_PORT $HONEYCOMB_E2E_OLDEST_PORT"; read -r <"$1"' _ "$work/chooser-a" \
  >"$work/chooser-a.out" &
chooser_a=$!
exec 6<"$work/chooser-a.out"
read -r hold_got <&6
exec 7>"$work/chooser-a"
flock -n "$HONEYCOMB_E2E_PORTS_LOCK" true && hold_got="$hold_got, lock free before the ports answer"
echo 0 >"$work/ticks"
VERIFY_CLOCK="$work/step-clock.sh $work/ticks" timeout 60 bash -c 'source scripts/e2e-names.sh; source scripts/verify-steps.sh
  e2e_ports_choose full; echo "$HONEYCOMB_E2E_PORT $HONEYCOMB_E2E_OLDEST_PORT"' >"$work/chooser-b.out" 2>/dev/null &
chooser_b=$!
printf '%s\n' 8180 18180 9180 19180 >"$work/busy-ports"
printf '%s\n' 8180 9180 >"$work/answering"
echo tick >"$work/poll"
wait "$chooser_b"
hold_got="$hold_got
$(cat "$work/chooser-b.out")"
echo >&7
exec 7>&- 6<&-
wait "$chooser_a"
hold_want="8180 9180
waiting for the ports lock ($HONEYCOMB_E2E_PORTS_LOCK)
got the ports lock after 4s
8181 9181"
if [ "$hold_got" != "$hold_want" ]; then
  echo "FAIL two choosers must take turns and different ports while the first Nextcloud is silent; got:"
  echo "$hold_got"
  failed=1
fi
if ! flock -w 10 "$HONEYCOMB_E2E_PORTS_LOCK" true; then
  echo "FAIL the ports lock must be released once the chooser is gone"
  failed=1
fi

# verify.sh reaps and removes containers only while it holds the slot, so no other run's bridge changes.
line_of() { grep -n -m1 -- "^$1" scripts/verify.sh | cut -d: -f1; }
take=$(line_of e2e_slot_take) reap=$(line_of e2e_reap_orphans) remove=$(line_of e2e_remove_own) release=$(line_of e2e_slot_release)
if ! [ -n "$take" ] || ! [ -n "$reap" ] || ! [ -n "$remove" ] || ! [ -n "$release" ] ||
  [ "$take" -gt "$reap" ] || [ "$remove" -gt "$release" ] || [ "$(line_of 'parallel_step e2e ')" -gt "$remove" ]; then
  echo "FAIL verify.sh must take the slot, reap, run the e2e, remove its own containers, then release: $take $reap $remove $release"
  failed=1
fi

exit $failed
