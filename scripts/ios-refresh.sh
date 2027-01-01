#!/usr/bin/env bash
# Puts this commit's code and data into an app that was built earlier, for .github/workflows/ios.yml. Compiling the
# app takes a Mac a quarter of an hour, and most changes are to TypeScript, which one file in the app holds. This does what
# React Native's own build step does (react-native-xcode.sh), and runs on Linux too. With PINPOINTS_NEXT=1 it puts in the new look.
#
#   scripts/ios-refresh.sh <Pinpoints.app>
#
# Only for an app with the same native parts: ios.yml compares their fingerprint.
set -euo pipefail

app=$(cd "$1" && pwd)
cd "$(dirname "$0")/../mobile"
test -f "$app/main.jsbundle" || { echo "$app has no main.jsbundle" >&2; exit 1; }
made=$(mktemp -d)
trap 'rm -rf "$made"' EXIT

npm run data
npx expo export:embed --platform ios --dev false --minify false --reset-cache \
  --entry-file index.js --bundle-output "$made/main.js" --assets-dest "$made"
# React Native pins this package to the engine that is in the app.
compiler=$(node --print "require('path').join(require('path').dirname(require.resolve('hermes-compiler/package.json', {paths: [require('path').dirname(require.resolve('react-native/package.json'))]})), 'hermesc')")
"$compiler/$([ "$(uname)" = Darwin ] && echo osx-bin || echo linux64-bin)/hermesc" -emit-binary -max-diagnostic-width=80 -O -out "$made/main.jsbundle" "$made/main.js" 2> "$made/log" || { cat "$made/log" >&2; exit 1; }
# The first bytes name the engine's version. Another one's app would stop at once.
version() { head -c 12 "$1" | od -An -tx1; }
test "$(version "$made/main.jsbundle")" = "$(version "$app/main.jsbundle")" || { echo "The app was built with another version of Hermes" >&2; exit 1; }
rm -rf "$app/assets"
cp -R "$made/assets" "$app/assets"
cp "$made/main.jsbundle" "$app/main.jsbundle"
