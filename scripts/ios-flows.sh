#!/usr/bin/env bash
# Runs a folder of Maestro flows in a simulator, for .github/workflows/ios.yml. On GitHub's machines
# the simulator sometimes stops answering, or shows Maestro an empty screen while the app is there.
# So a run has a time limit, and one that fails gets a second try after the simulator is restarted.
#
#   scripts/ios-flows.sh <simulator udid> <folder of flows> <minutes a try may take> <folder for results>
set -euo pipefail

udid=$1 flows=$2 minutes=$3 out=$4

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

try() {
  limit $((minutes * 60)) maestro --device "$udid" test \
    --debug-output "$out/maestro" --test-output-dir "$out/shots" "$flows"
}

try && exit
echo "::warning::The flows in $flows failed or ran out of time. Restarting the simulator to try once more."
restart
try
