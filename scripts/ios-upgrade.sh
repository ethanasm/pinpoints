#!/usr/bin/env bash
# Takes an older app with saved places through what can go wrong on a phone, with downloads from the live site: no
# connection, being ended half way through a download, a damaged file and an update. For .github/workflows/ios-upgrade.yml, on a
# machine that is thrown away: it changes /etc/hosts.
#
#   scripts/ios-upgrade.sh <simulator udid> <older Pinpoints.app> <newer Pinpoints.app> <folder for results>
set -euo pipefail

udid=$1 older=$2 newer=$3 out=$4
here=$(cd "$(dirname "$0")" && pwd)
id=me.ethanasm.pinpoints host=pinpoints.ethanasm.me
mkdir -p "$out"
hosts=$(mktemp) && cp /etc/hosts "$hosts"
trap 'sudo cp "$hosts" /etc/hosts; sudo pkill -f ios-upgrade/stall.py || true' EXIT

say() { echo "$*" | tee -a "$out/steps.txt"; }
fail() { say "FAILED: $*"; exit 1; }
phone() { xcrun simctl get_app_container "$udid" "$id" data; }
md5_of() { md5 -q "$1"; }
packs() { ls "$(phone)/Library/Caches/hotels" 2> /dev/null || true; }

point() { # point <name>...: this machine for these, and every other name for where it really is
  { cat "$hosts"; if [ $# -gt 0 ]; then printf '127.0.0.1 %s\n' "$@"; fi; } | sudo tee /etc/hosts > /dev/null
  sudo dscacheutil -flushcache
  sudo killall -HUP mDNSResponder
  sleep 1
}
offline() { point "$host" tiles.openfreemap.org; if curl -s -m 5 -o /dev/null "https://$host/"; then fail "the site can still be reached"; fi; }
online() { point; curl -sf -m 20 -o /dev/null "https://$host/data/app.json" || fail "the site can't be reached"; }

run() { # run <flow> <step>
  local try
  for try in 1 2; do
    if MAESTRO_CLI_NO_ANALYTICS=1 maestro --device "$udid" test -e STEP="$2" --test-output-dir "$out/$2-$try" "$here/ios-upgrade/$1.yaml" > "$out/$2-$try.txt" 2>&1; then return 0; fi
    tail -5 "$out/$2-$try.txt"
  done
  return 1
}
kept() { # kept <step>: the saved file is as it was, and the app shows it
  run kept "$1" || fail "$1: the app doesn't show what was saved"
  xcrun simctl terminate "$udid" "$id" || true
  test "$(md5_of "$(phone)/Documents/saved.json")" = "$saved" || fail "$1: the saved file changed"
  say "ok $1: both are still saved. Downloaded hotels: $(packs | tr '\n' ' ')"
}
fetched() { # Opens the app until it has the site's hotels.
  xcrun simctl launch "$udid" "$id" > /dev/null
  for _ in $(seq 120); do [ "$(packs)" = "$version.pack" ] && break; sleep 1; done
  xcrun simctl terminate "$udid" "$id"
  test "$(packs)" = "$version.pack" || fail "the site's hotels never came"
  test "$(md5_of "$(phone)/Library/Caches/hotels/$version.pack")" = "$sum" || fail "the hotels aren't the site's"
}

online
index=$(curl -sf "https://$host/data/app.json")
version=$(jq -r .hotels.version <<< "$index") sum=$(jq -r .hotels.md5 <<< "$index")
say "the live site has hotels $version of $(jq -r .hotels.built <<< "$index")"

offline
xcrun simctl install "$udid" "$older"
run save 1-save || fail "couldn't save on the older app"
xcrun simctl terminate "$udid" "$id" || true
saved=$(md5_of "$(phone)/Documents/saved.json")
cp "$(phone)/Documents/saved.json" "$out/"
test "$(jq length "$out/saved.json")" = 2 || fail "two should be saved"
test -z "$(packs)" || fail "hotels came without a connection"
say "ok 1-save: saved on the older app, offline"
kept 2-offline

# The real site through a connection that stops after 600 KB, which is part of the hotels, so that the app is ended with them half way.
address=$(dig +short "$host" A | grep -Em1 '^[0-9.]+$')
sudo python3 "$here/ios-upgrade/stall.py" "$address" 600000 > "$out/stall.txt" 2>&1 &
point "$host"
xcrun simctl launch "$udid" "$id" > /dev/null
for _ in $(seq 60); do
  if grep -q stopped "$out/stall.txt"; then break; fi
  sleep 1
done
grep -q stopped "$out/stall.txt" || fail "the download never got half way"
sleep 2
xcrun simctl terminate "$udid" "$id"
sudo pkill -f ios-upgrade/stall.py || true
test -z "$(packs)" || fail "the download was already whole"
say "ended the app half way: $(tail -1 "$out/stall.txt")"
offline
kept 3-ended-half-way

online
fetched
say "ok 4-fetched: the whole download came the next time"
offline
kept 4-fetched

file="$(phone)/Library/Caches/hotels/$version.pack"
truncate -s -100 "$file" 2> /dev/null || python3 -c 'import os, sys; os.truncate(sys.argv[1], os.path.getsize(sys.argv[1]) - 100)' "$file"
kept 5-damaged
test -z "$(packs)" || fail "the damaged file is still there"

online
fetched
offline
xcrun simctl install "$udid" "$newer"
cmp "$newer/main.jsbundle" "$(xcrun simctl get_app_container "$udid" "$id" app)/main.jsbundle" || fail "the newer app isn't the one on the phone"
if cmp -s "$older/main.jsbundle" "$newer/main.jsbundle"; then fail "both apps are the same"; fi
kept 6-updated
test "$(packs)" = "$version.pack" || fail "the update lost the newest hotels"

# A file damaged without changing its size. First as the older app named it, then under the name the newer one gives it, which
# holds its checksum. That one is put there by hand, since the newer app may already have the site's hotels inside.
# The update gave the app's files another folder.
file="$(phone)/Library/Caches/hotels/$version.pack"
whole=$(mktemp) && cp "$file" "$whole"
python3 -c 'import sys; f = open(sys.argv[1], "r+b"); f.seek(-12, 2); f.write(b" " * 12)' "$file"
kept 7-damaged-same-size
test -z "$(packs)" || fail "the older app's damaged file is still there"
file="$(phone)/Library/Caches/hotels/$version.$sum.pack"
mkdir -p "$(dirname "$file")" && cp "$whole" "$file"
kept 8-whole
test "$(packs)" = "$version.$sum.pack" || fail "a whole file was dropped"
# One digit for another, which leaves it readable, so that only the checksum can tell.
python3 -c 'import re, sys; f = open(sys.argv[1], "r+b"); f.seek(-200, 2); end = f.read(); at = [m.start() for m in re.finditer(rb"[0-9]", end)][-1]; f.seek(at - 200, 2); f.write(b"%d" % ((int(end[at:at + 1]) + 1) % 10))' "$file"
kept 9-damaged-same-size
test -z "$(packs)" || fail "the damaged file is still there"

# And the other way round, to know that all this would notice: without the file, the Saved tab has to be empty.
rm "$(phone)/Documents/saved.json"
run empty 10-control || fail "nothing was saved, and the app still shows something"
say "ok 10-control: with the saved file taken away, nothing is saved"
