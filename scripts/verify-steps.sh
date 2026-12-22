#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Sourced by verify.sh: timed steps, parallel steps in start order, the per-worktree e2e slot and the host-wide ports lock; tests replace the VERIFY_* seams.

VERIFY_CLOCK=${VERIFY_CLOCK:-"date +%s"}
VERIFY_PROCESS_ALIVE=${VERIFY_PROCESS_ALIVE:-process_alive}
VERIFY_PORT_BUSY=${VERIFY_PORT_BUSY:-port_busy}
VERIFY_PORT_ANSWERS=${VERIFY_PORT_ANSWERS:-port_answers}
VERIFY_POLL=${VERIFY_POLL:-"sleep 1"}
# The ports after the wanted one that a busy port may move to.
E2E_PORT_SEARCH=100
export HONEYCOMB_E2E_OWNER=${HONEYCOMB_E2E_OWNER:-$$@$(uname -n)}
failed=0
verify_start=$($VERIFY_CLOCK)
parallel_pids=()
parallel_logs=()
skipped=()

# Prints the result line, and the full output on failure; returns 1 when the command fails.
run_step() {
  local name=$1 log began ended status=0
  shift
  log=$(mktemp)
  began=$($VERIFY_CLOCK)
  "$@" >"$log" 2>&1 9>&- || status=1
  ended=$($VERIFY_CLOCK)
  if [ "$status" -eq 0 ]; then
    echo "ok   $name ($((ended - began))s)"
  else
    echo "FAIL $name ($((ended - began))s)"
    cat "$log"
  fi
  rm -f "$log"
  return "$status"
}

step() {
  run_step "$@" || failed=1
}

parallel_step() {
  local out
  out=$(mktemp)
  run_step "$@" >"$out" 2>&1 &
  parallel_pids+=($!)
  parallel_logs+=("$out")
}

# Waits for every parallel step and prints their results in the order they started.
parallel_wait() {
  local i
  for i in "${!parallel_pids[@]}"; do
    wait "${parallel_pids[$i]}" || failed=1
    cat "${parallel_logs[$i]}"
    rm -f "${parallel_logs[$i]}"
  done
  parallel_pids=()
  parallel_logs=()
}

# Prints the lock file of the current worktree's e2e slot.
e2e_lock_path() { echo "${HONEYCOMB_E2E_LOCK:-/tmp/honeycomb-e2e-$(pwd | sha1sum | cut -c1-12).lock}"; }

# Takes this worktree's e2e slot on fd 9 (HONEYCOMB_E2E_LOCK) and prints how long it waited when busy.
e2e_slot_take() {
  local lock began
  lock=$(e2e_lock_path)
  exec 9>>"$lock" || return 1
  flock -n 9 && return 0
  echo "waiting for the e2e slot ($lock)"
  began=$($VERIFY_CLOCK)
  flock 9 || return 1
  echo "got the e2e slot after $(($($VERIFY_CLOCK) - began))s"
}

# Unlocks explicitly, since the steps' children inherit fd 9.
e2e_slot_release() {
  flock -u 9
  exec 9>&-
}

process_alive() { ps -p "$1" >/dev/null 2>&1; }

port_busy() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }

port_answers() { curl -sf -o /dev/null "http://127.0.0.1:$1/status.php"; }

# Prints "<id> <owner>" per container on the host; the owner is empty without the label.
e2e_labelled_containers() {
  docker ps --all --format "{{.ID}} {{.Label \"$E2E_OWNER_LABEL\"}}"
}

# Succeeds when container <id> no longer exists, as a --rm one may vanish between listing and removal.
e2e_container_gone() { ! docker container inspect "$1" >/dev/null 2>&1; }

# Removes container <id> with its anonymous volumes; fails and names any volume that outlives it.
e2e_remove_container() {
  local id=$1 volumes volume left=0
  if ! volumes=$(docker inspect --format '{{range .Mounts}}{{if eq .Type "volume"}}{{println .Name}}{{end}}{{end}}' "$id" 2>/dev/null); then
    e2e_container_gone "$id"
    return
  fi
  docker rm --force --volumes "$id" >/dev/null || e2e_container_gone "$id" || return 1
  for volume in $volumes; do
    docker volume inspect "$volume" >/dev/null 2>&1 || continue
    echo "the e2e container $id left its volume $volume behind" >&2
    left=1
  done
  return "$left"
}

# Removes the labelled containers on this host whose owner process is gone; others are left alone.
e2e_reap_orphans() {
  local containers id owner host
  containers=$(e2e_labelled_containers) || return 1
  host=$(uname -n)
  while read -r id owner; do
    [ -n "$owner" ] && [ "${owner#*@}" = "$host" ] || continue
    $VERIFY_PROCESS_ALIVE "${owner%%@*}" && continue
    e2e_remove_container "$id" || return 1
    echo "removed the orphaned e2e container $id (owner $owner)"
  done <<<"$containers"
}

# Removes the containers this run owns with their volumes; fails when one is left behind.
e2e_remove_own() {
  local containers id owner status=0
  containers=$(e2e_labelled_containers) || return 1
  while read -r id owner; do
    [ "$owner" = "$HONEYCOMB_E2E_OWNER" ] || continue
    e2e_remove_container "$id" || status=1
  done <<<"$containers"
  return "$status"
}

# Removes this run's containers when the shell ends, by exit or by an aborting signal.
e2e_remove_on_exit() {
  trap e2e_remove_own EXIT
  trap 'exit 129' HUP
  trap 'exit 130' INT
  trap 'exit 143' TERM
}

# Prints the first port from $1 on that is free, with its stub port, and not among the other arguments; never waits.
e2e_free_port() {
  local wanted=$1 port
  shift
  e2e_port_valid "$wanted" || return 1
  for ((port = wanted; port < wanted + E2E_PORT_SEARCH && port <= E2E_MAX_PORT; port++)); do
    [[ " $* " == *" $port "* ]] && continue
    if ! $VERIFY_PORT_BUSY "$port" && ! $VERIFY_PORT_BUSY "$(e2e_stub_port "$port")"; then
      [ "$port" -eq "$wanted" ] || echo "port $wanted is busy, using $port" >&2
      echo "$port"
      return 0
    fi
  done
  echo "no free port from $wanted to $((wanted + E2E_PORT_SEARCH - 1))" >&2
  return 1
}

# Prints the lock file every worktree on this host chooses its ports under.
e2e_ports_lock_path() { echo "${HONEYCOMB_E2E_PORTS_LOCK:-/tmp/honeycomb-e2e-ports.lock}"; }

# Takes the host-wide ports lock on fd 8 and prints how long it waited when busy.
e2e_ports_lock() {
  local lock began
  lock=$(e2e_ports_lock_path)
  exec 8>>"$lock" || return 1
  flock -n 8 && return 0
  echo "waiting for the ports lock ($lock)"
  began=$($VERIFY_CLOCK)
  flock 8 || return 1
  echo "got the ports lock after $(($($VERIFY_CLOCK) - began))s"
}

# Holds fd 8 until every port answers or process $1 is gone; Apache listens only after the install, so a probe alone cannot reserve a port.
e2e_ports_hold() {
  local parent=$1 port
  shift
  for port in "$@"; do
    until $VERIFY_PORT_ANSWERS "$port"; do
      $VERIFY_PROCESS_ALIVE "$parent" || return 0
      $VERIFY_POLL
    done
  done
}

# Adds the first free port from $1 on to e2e_ports, under the ports lock; the lock is let go when there is none.
e2e_ports=()
e2e_ports_take() {
  local port
  port=$(e2e_free_port "$1" "${e2e_ports[@]}") || { exec 8>&-; return 1; }
  e2e_ports+=("$port")
}

# Leaves the ports lock to a background process that holds it until every taken port answers.
e2e_ports_handover() {
  e2e_ports_hold $$ "${e2e_ports[@]}" </dev/null >/dev/null 2>&1 &
  exec 8>&-
}

# Exports a free port for the e2e and, in the full tier ($1), one for the oldest-Nextcloud e2e; the ports lock is held until they answer.
e2e_ports_choose() {
  e2e_ports=()
  e2e_ports_lock || return 1
  e2e_ports_take "$(e2e_port)" || return 1
  export HONEYCOMB_E2E_PORT=${e2e_ports[0]}
  if [ "$1" = full ]; then
    e2e_ports_take "$(e2e_oldest_port)" || return 1
    export HONEYCOMB_E2E_OLDEST_PORT=${e2e_ports[1]}
  fi
  e2e_ports_handover
}

# Fills e2e_ports with $1 free ports, counted up from the e2e port; the ports lock is held until they answer.
e2e_ports_choose_row() {
  local i
  e2e_ports=()
  e2e_ports_lock || return 1
  for ((i = 0; i < $1; i++)); do e2e_ports_take $(($(e2e_port) + i)) || return 1; done
  e2e_ports_handover
}

# Records a stage the tier leaves to CI, so the end of the run names it.
skip() { skipped+=("$1"); }

# Prints the skipped stages and the total duration; the caller exits with $failed.
verify_total() {
  [ "${#skipped[@]}" -eq 0 ] || echo "skipped (CI runs them): $(printf '%s, ' "${skipped[@]}" | sed 's/, $//')"
  echo "total $(($($VERIFY_CLOCK) - verify_start))s"
}

# Runs the Playwright matrix of tier $1 with the remaining arguments on freshly chosen ports; without a free port no Nextcloud starts and the stage fails.
e2e_steps() {
  local mode=$1
  shift
  if ! e2e_ports_choose "$mode"; then
    echo "FAIL e2e (no free port)"
    failed=1
    return 0
  fi
  parallel_step e2e env HONEYCOMB_E2E_KEEP=1 npx playwright test "$@"
  [ "$mode" = full ] || return 0
  parallel_step "e2e oldest" env HONEYCOMB_E2E_KEEP=1 HONEYCOMB_E2E_NEXTCLOUD=oldest HONEYCOMB_E2E_PORT="$HONEYCOMB_E2E_OLDEST_PORT" npx playwright test
}
