#!/usr/bin/env bash
# Runs Maestro flows in a simulator, for .github/workflows/ios.yml. On GitHub's machines the simulator
# sometimes stops answering, or shows Maestro an empty screen while the app is there. So a run that
# writes nothing for seven minutes is ended, and the flows that didn't pass are tried again, twice at most,
# after the simulator is restarted.
#
#   scripts/ios-flows.sh <simulator udid> <folder for results> <flow>...
#
# SET, when given, is what `simctl ui` sets before every try, such as "appearance dark".
# A flow's `name:` has to be the name of its file. The simulator has to be running, with the app on it.
set -euo pipefail

udid=$1 out=$2
read -ra look <<< "${SET:-}"
shift 2
# Minutes without news, minutes a try may take in all, how many tries, and the minute after which no other begins.
QUIET=7 MOST=17 TRIES=3 LAST=30

# macOS has no `timeout`. The alarm outlives exec, and ends the command that takes perl's place.
limit() { perl -e 'alarm shift; exec @ARGV or exit 127' "$@"; }

restart() {
  limit 180 xcrun simctl shutdown "$udid" || {
    # Not even that answers. End the simulator itself, or the next try would get the same broken one, and
    # the service that runs simulators, which comes back by itself.
    pkill -9 launchd_sim || true
    killall -9 com.apple.CoreSimulator.CoreSimulatorService || true
    sleep 10
    limit 120 xcrun simctl shutdown "$udid" || true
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

# try <number> <flow>...
try() {
  local number=$1 log="$out/maestro/try-$1.txt" pid began=$SECONDS
  shift
  mkdir -p "$out/shots/try-$number"
  touch "$log"
  # Each time, as a restart may lose it. Without it the flows would pass and show the wrong thing.
  if [ "${#look[@]}" -gt 0 ]; then
    limit 60 xcrun simctl ui "$udid" "${look[@]}" || { echo "::warning::Couldn't set ${look[*]}."; return 1; }
  fi
  # Keep Reduce Motion on so map glides and sheet springs settle at once (mobile/src/motion.ts).
  limit 30 xcrun simctl spawn "$udid" defaults write com.apple.Accessibility ReduceMotionEnabled -bool YES || true
  limit 30 xcrun simctl spawn "$udid" notifyutil -p com.apple.accessibility.reduce.motion.status || true
  # As in Apple's own pictures. It says nothing about the app, so nothing fails without it.
  limit 60 xcrun simctl status_bar "$udid" override --time 9:41 --dataNetwork wifi --wifiBars 3 --cellularBars 4 --batteryState discharging --batteryLevel 100 || true
  MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true \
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

left=("$@") number=1
until try "$number" "${left[@]}"; do
  again=()
  for flow in "${left[@]}"; do
    grep -qF "[Passed] $(basename "$flow" .yaml) " "$out/maestro/try-$number.txt" || again+=("$flow")
  done
  # All passed, and only the ending went wrong: once more, to be sure.
  [ "${#again[@]}" -gt 0 ] || again=("${left[@]}")
  left=("${again[@]}")
  if [ "$number" -eq "$TRIES" ] || [ "$SECONDS" -gt $((LAST * 60)) ]; then exit 1; fi
  number=$((number + 1))
  echo "::warning::Restarting the simulator for try $number: ${left[*]}"
  restart || echo "::warning::The simulator didn't restart properly."
done
