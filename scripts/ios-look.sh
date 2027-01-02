#!/usr/bin/env bash
# Stops when an iPhone app doesn't have the look it was asked for: the new one with PINPOINTS_NEXT=1, and the old one without. The
# switch has to get through Xcode, and nothing else would notice. Each look's globes have names of their own.
#
#   scripts/ios-look.sh <Pinpoints.app>
set -euo pipefail

globe=$(find "$1/assets" -path '*globes/hotels*.webp')
case "$globe" in
  "") echo "::error::$1 has no globe to tell its look by"; exit 1 ;;
  *hotels.next.webp) has=1 ;;
  *) has= ;;
esac
if [ "$has" != "${PINPOINTS_NEXT:-}" ]; then echo "::error::The app doesn't have the look that PINPOINTS_NEXT asks for: $globe"; exit 1; fi
