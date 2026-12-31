#!/usr/bin/env bash
# Says whether a commit of main that passed CI should be published: yes, unless a newer one has had its turn.
#
#   deploy-turn.sh pages|worker claim   write down that this commit's turn has come, then answer
#   deploy-turn.sh pages|worker         answer again, right before publishing
#
# A turn is a commit status called deploy-pages or deploy-worker. It is written before publishing, so an older
# commit can never land on top of a newer one, however long either takes. Two that claim at the same moment both
# write first and look second, so the older one always sees the newer. If publishing a commit fails, start its
# run again: older ones won't take its place.
#
# Needs SHA, GH_TOKEN, GITHUB_REPOSITORY and GITHUB_OUTPUT, and writes deploy=true or deploy=false.
set -euo pipefail
name=deploy-$1

answer() { echo "::notice::$2"; echo "deploy=$1" >> "$GITHUB_OUTPUT"; exit 0; }

# Newest first. The event names the commit, so this is also what proves that it is on main.
main=$(gh api "repos/$GITHUB_REPOSITORY/commits?sha=main&per_page=100" --jq '.[].sha')
grep -qx "$SHA" <<< "$main" || answer false "Skipping $SHA: it isn't one of main's newest 100 commits."

if [ "${2:-}" = claim ]; then
  gh api -X POST "repos/$GITHUB_REPOSITORY/statuses/$SHA" -f state=success -f context="$name" \
    -f description="Passed CI. Published unless a newer commit was first." > /dev/null
fi

for newer in $main; do
  [ "$newer" != "$SHA" ] || break
  turns=$(gh api "repos/$GITHUB_REPOSITORY/commits/$newer/status?per_page=100" --jq '.statuses[].context')
  if grep -qx "$name" <<< "$turns"; then answer false "Skipping $SHA: $newer is newer and has had its turn."; fi
done
answer true "Publishing $SHA."
