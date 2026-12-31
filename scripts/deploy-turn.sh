#!/usr/bin/env bash
# Says whether a commit of main that passed CI should be published: yes, unless a newer one was already.
#
#   deploy-turn.sh pages|worker         answer
#   deploy-turn.sh pages|worker claim   answer, and if it's yes, write down that this commit is being published
#
# It is written as a commit status called deploy-turn-pages or deploy-turn-worker, right before publishing and in
# a job that runs one at a time, so an older commit can never land on top of a newer one. If publishing fails
# halfway, start that run again: older ones won't take its place.
#
# Needs SHA, GH_TOKEN, GITHUB_REPOSITORY and GITHUB_OUTPUT, and writes deploy=true or deploy=false.
set -euo pipefail
name=deploy-turn-$1

skip() { echo "::notice::Skipping $SHA: $1"; echo "deploy=false" >> "$GITHUB_OUTPUT"; exit 0; }

# Newest first. The event names the commit, so this is also what proves that it is on main.
main=$(gh api "repos/$GITHUB_REPOSITORY/commits?sha=main&per_page=100" --jq '.[].sha')
grep -qx "$SHA" <<< "$main" || skip "it isn't one of main's newest 100 commits."

for newer in $main; do
  [ "$newer" != "$SHA" ] || break
  turns=$(gh api "repos/$GITHUB_REPOSITORY/commits/$newer/status?per_page=100" --jq '.statuses[].context')
  if grep -qx "$name" <<< "$turns"; then skip "$newer is newer and was published first."; fi
done

if [ "${2:-}" = claim ]; then
  gh api -X POST "repos/$GITHUB_REPOSITORY/statuses/$SHA" -f state=success -f context="$name" \
    -f description="Its turn to be published came. The deploy run says how it went." > /dev/null
fi
echo "deploy=true" >> "$GITHUB_OUTPUT"
