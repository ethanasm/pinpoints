#!/usr/bin/env bash
# Configures a shut-down iOS simulator before its first boot, for .github/workflows/ios.yml:
#  1. Writes launchd_sim's disabled.plist so background daemons the tests never touch
#     (PosterBoard, widgets, apsd, Siri, iCloud, Photos, Health, etc.) never start.
#  2. Enables Reduce Motion so map glides and sheet springs settle at once (mobile/src/motion.ts),
#     matching web/playwright.config.ts.
#
#   scripts/ios-sim-prep.sh <simulator udid>
set -euo pipefail

udid=${1:?simulator UDID required}
[[ "$udid" =~ ^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$ ]] || { echo "Invalid simulator UDID: $udid" >&2; exit 1; }

list="$(cd "$(dirname "$0")" && pwd)/ios-slim-services.txt"

python3 - "$udid" "$list" <<'PY'
import os
import plistlib
import sys
import tempfile

udid, list_path = sys.argv[1], sys.argv[2]

with open(list_path, "r", encoding="utf-8") as fh:
    labels = [
        line.strip()
        for line in fh
        if line.strip() and not line.lstrip().startswith("#")
    ]

# launchd_sim reads its disable overrides from this per-UDID host directory at boot.
# Merging preserves any explicit false (enabled) entries written by the runtime.
disabled_root = os.environ.get("SIM_DISABLED_ROOT") or "/private/var/tmp"
store_dir = os.path.join(disabled_root, f"com.apple.CoreSimulator.SimDevice.{udid}")
store_path = os.path.join(store_dir, "disabled.plist")
os.makedirs(store_dir, mode=0o700, exist_ok=True)
entries = {}
if os.path.exists(store_path):
    with open(store_path, "rb") as fh:
        data = plistlib.load(fh)
        if isinstance(data, dict):
            entries.update(data)
for label in labels:
    entries[label] = True

fd, tmp = tempfile.mkstemp(prefix="disabled.plist.", dir=store_dir)
try:
    with os.fdopen(fd, "wb") as fh:
        plistlib.dump(entries, fh, fmt=plistlib.FMT_XML, sort_keys=True)
    os.chmod(tmp, 0o644)
    os.replace(tmp, store_path)
except BaseException:
    if os.path.exists(tmp):
        os.unlink(tmp)
    raise

# Turn on Reduce Motion before boot when the simulator's Preferences folder already exists.
devices_root = (
    os.environ.get("SIM_DEVICES_ROOT")
    or os.path.expanduser("~/Library/Developer/CoreSimulator/Devices")
)
prefs_dir = os.path.join(devices_root, udid, "data/Library/Preferences")
if os.path.isdir(prefs_dir):
    acc_path = os.path.join(prefs_dir, "com.apple.Accessibility.plist")
    acc = {}
    if os.path.exists(acc_path):
        with open(acc_path, "rb") as fh:
            data = plistlib.load(fh)
            if isinstance(data, dict):
                acc.update(data)
    acc["ReduceMotionEnabled"] = True
    fd2, tmp2 = tempfile.mkstemp(prefix="com.apple.Accessibility.", dir=prefs_dir)
    try:
        with os.fdopen(fd2, "wb") as fh:
            plistlib.dump(acc, fh, fmt=plistlib.FMT_BINARY)
        os.chmod(tmp2, 0o644)
        os.replace(tmp2, acc_path)
    except BaseException:
        if os.path.exists(tmp2):
            os.unlink(tmp2)
        raise
PY
