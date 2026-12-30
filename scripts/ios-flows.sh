#!/usr/bin/env bash
# Runs Maestro flows in a simulator, for .github/workflows/ios.yml. On GitHub's machines the simulator
# sometimes stops answering, or shows Maestro an empty screen while the app is there. So a run that
# writes nothing for five minutes is ended, and the flows that didn't pass get a second try after the
# simulator is restarted.
#
#   scripts/ios-flows.sh <simulator udid> <folder for results> <flow>...
#
# A flow's `name:` has to be the name of its file. The simulator has to be running, with the app on it.
set -euo pipefail

udid=$1 out=$2
shift 2
# Minutes without news, and minutes a try may take in all.
QUIET=5 MOST=15

# macOS has no `timeout`. The alarm outlives exec, and ends the command that takes perl's place.
limit() { perl -e 'alarm shift; exec @ARGV or exit 127' "$@"; }

restart() {
  limit 60 xcrun simctl shutdown "$udid" || {
    # Not even that answers: end the service that runs simulators. It comes back by itself.
    killall -9 com.apple.CoreSimulator.CoreSimulatorService || true
    sleep 5
    limit 60 xcrun simctl shutdown "$udid" || true
  }
  limit 600 xcrun simctl bootstatus "$udid" -b
}

# What the machine is doing, and where the app is when it keeps a processor busy for a minute and a
# half: a run that ends with the machine gone leaves nothing else to go by.
watch() {
  local busy=0 taken=0 pid cpu
  while sleep 30; do
    { date -u +%T; uptime; memory_pressure -Q | tail -1; ps -Ao pid,pcpu,rss,comm -r | head -9; } >> "$out/shots/machine.txt" 2>&1 || true
    read -r pid cpu < <(ps -Ao pid,pcpu,comm | awk '/Pinpoints$/ { print $1, int($2); exit }') || { busy=0; continue; }
    if [ "$cpu" -lt 80 ]; then busy=0; continue; fi
    busy=$((busy + 1))
    if [ "$busy" -ge 3 ] && [ "$taken" -lt 3 ]; then
      taken=$((taken + 1)) busy=0
      limit 60 sample "$pid" 3 -file "$out/shots/busy-$taken.txt" > /dev/null 2>&1 || true
    fi
  done
}

# try <1 or 2> <flow>...
try() {
  local number=$1 log="$out/maestro/try-$1.txt" pid began=$SECONDS
  shift
  mkdir -p "$out/shots/try-$number"
  touch "$log"
  maestro --device "$udid" test --debug-output "$out/maestro/try-$number" --test-output-dir "$out/shots/try-$number" "$@" > "$log" 2>&1 &
  pid=$!
  # A Mac rounds the age of a file up to the next minute, so one more is asked for.
  while kill -0 "$pid" 2> /dev/null; do
    sleep 5
    if [ -z "$(find "$out" \( -name maestro.log -o -name '*.png' -o -name 'try-*.txt' \) -mmin "-$((QUIET + 1))" | head -1)" ]; then
      echo "::warning::Nothing happened for $QUIET minutes, so this try is ended."
    elif [ $((SECONDS - began)) -gt $((MOST * 60)) ]; then
      echo "::warning::This try took more than $MOST minutes, so it is ended."
    else
      continue
    fi
    kill -9 "$pid" || true
    break
  done
  wait "$pid" 2> /dev/null && ended=0 || ended=$?
  cat "$log"
  return "$ended"
}

mkdir -p "$out/shots" "$out/maestro"
watch &
watcher=$!
trap 'kill "$watcher" 2> /dev/null || true' EXIT

try 1 "$@" && exit
again=()
for flow in "$@"; do
  grep -qF "[Passed] $(basename "$flow" .yaml) " "$out/maestro/try-1.txt" || again+=("$flow")
done
[ "${#again[@]}" -gt 0 ] || again=("$@")
echo "::warning::Restarting the simulator to try once more: ${again[*]}"
restart
try 2 "${again[@]}"
