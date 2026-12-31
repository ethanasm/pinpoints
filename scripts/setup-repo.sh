#!/usr/bin/env bash
# Applies the GitHub settings for ethanasm/pinpoints and prints them back. Needs `gh` signed in as
# a repo admin, plus jq and ssh-keygen. Safe to run again: it only creates what is missing.
#
#   scripts/setup-repo.sh           apply, then print every setting
#   scripts/setup-repo.sh --check   only print
#
# It never prints a key, and only reads from tiny-transit (the ruleset it copies).
set -euo pipefail

REPO=ethanasm/pinpoints
SOURCE=ethanasm/tiny-transit
DOMAIN=pinpoints.ethanasm.me
R=repos/$REPO
KEY_TITLE="weekly data refresh"
SECRET=DATA_DEPLOY_KEY
# The key gets past the ruleset, so its secret lives in an environment only main can use.
ENVIRONMENT=data-refresh
# Holds the Cloudflare token that deploys the Worker, put in by hand (.github/workflows/deploy-worker.yml).
CLOUDFLARE=cloudflare
# Holds the App Store Connect key that sends the app to TestFlight, put in by hand (.github/workflows/testflight.yml).
TESTFLIGHT=testflight
RULESET='{name,target,enforcement,conditions,rules,bypass_actors}'

step() { printf '\n== %s\n' "$*"; }

ruleset_id() { gh api "repos/$1/rulesets" --jq '.[] | select(.name == "main") | .id' | head -n1; }
ruleset() { gh api "repos/$1/rulesets/$(ruleset_id "$1")" | jq -S "$RULESET"; }

# Makes an environment whose secrets only main can use.
main_only() {
  gh api -X PUT "$R/environments/$1" --input - >/dev/null <<'JSON'
{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}
JSON
  [ -n "$(gh api "$R/environments/$1/deployment-branch-policies" --jq '.branch_policies[] | select(.name == "main") | .name')" ] ||
    gh api -X POST "$R/environments/$1/deployment-branch-policies" -f name=main -f type=branch >/dev/null
}

apply() {
  step "Merge settings, wiki, description, homepage"
  gh api -X PATCH "$R" \
    -F allow_squash_merge=true -F allow_merge_commit=false -F allow_rebase_merge=false \
    -F allow_auto_merge=true -F allow_update_branch=true -F delete_branch_on_merge=true \
    -F has_wiki=false -f homepage="https://$DOMAIN" \
    -f description="Find hotels by loyalty program, see which airlines fly there nonstop, and follow the long-distance trains, all on one map." \
    >/dev/null

  step "Topics"
  gh api -X PUT "$R/topics" --input - >/dev/null <<'JSON'
{"names":["hotels","loyalty-programs","flights","airlines","airline-routes","travel","map","maplibre","openfreemap","overture-maps","alltheplaces","openstreetmap","adsb","trains","gtfs","github-pages","static-site","typescript","preact","vite"]}
JSON

  step "Private vulnerability reporting (SECURITY.md points at it)"
  gh api -X PUT "$R/private-vulnerability-reporting" >/dev/null

  step "Labels the labeler uses"
  gh label create web -R "$REPO" --color 1d76db --description "The site (web/)" --force
  gh label create mobile -R "$REPO" --color 5319e7 --description "The iPhone app (mobile/)" --force
  gh label create data -R "$REPO" --color 0e8a16 --description "Hotel and region data (data/, shared/)" --force
  gh label create tools -R "$REPO" --color c5def5 --description "Data build and scripts (tools/, scripts/)" --force
  gh label create ci -R "$REPO" --color bfd4f2 --description "GitHub Actions and repo automation" --force

  step "Pages: deploy from GitHub Actions at $DOMAIN"
  gh api "$R/pages" >/dev/null 2>&1 || gh api -X POST "$R/pages" -f build_type=workflow >/dev/null
  gh api -X PUT "$R/pages" -f build_type=workflow -f cname="$DOMAIN" >/dev/null
  # GitHub refuses this until the certificate exists, which needs the DNS record and some minutes.
  local error
  error=$(gh api -X PUT "$R/pages" -F https_enforced=true 2>&1 >/dev/null) ||
    echo "HTTPS isn't enforced yet: $error. Run this script again once the certificate is issued."

  step "Environment for the Worker's Cloudflare token"
  main_only "$CLOUDFLARE"

  step "Environment for the App Store Connect key"
  main_only "$TESTFLIGHT"

  step "Deploy key for the weekly data commit"
  local keys secrets
  main_only "$ENVIRONMENT"
  keys=$(gh api "$R/keys" --jq ".[] | select(.title == \"$KEY_TITLE\") | .id")
  secrets=$(gh api "$R/environments/$ENVIRONMENT/secrets" --jq ".secrets[] | select(.name == \"$SECRET\") | .name")
  if [ -n "$keys" ] && [ -n "$secrets" ]; then
    echo "Already there."
  elif [ -n "$keys" ]; then
    echo "The key exists but the $SECRET secret doesn't. Delete the key in the repo settings and run this again." >&2
    exit 1
  else
    local dir
    dir=$(mktemp -d)
    # shellcheck disable=SC2064 # expand now: `dir` is local
    trap "rm -rf '$dir'" EXIT
    ssh-keygen -q -t ed25519 -N '' -C "$REPO data refresh" -f "$dir/key"
    gh api -X POST "$R/keys" -f title="$KEY_TITLE" -f key="$(cat "$dir/key.pub")" -F read_only=false >/dev/null
    gh secret set "$SECRET" -R "$REPO" --env "$ENVIRONMENT" <"$dir/key"
    rm -rf "$dir"
  fi

  # Last, so that a failure above never leaves main locked half way.
  step "Ruleset: copied from $SOURCE"
  if [ -n "$(ruleset_id "$REPO")" ]; then
    echo "Already there."
  else
    ruleset "$SOURCE" | gh api -X POST "$R/rulesets" --input - >/dev/null
  fi
}

check() {
  step "Read back: repo"
  gh api "$R" | jq '{description, homepage, topics, visibility, default_branch, has_wiki, allow_squash_merge,
    allow_merge_commit, allow_rebase_merge, allow_auto_merge, allow_update_branch, delete_branch_on_merge}'
  step "Read back: ruleset"
  if [ -z "$(ruleset_id "$REPO")" ]; then
    echo "MISSING."
  else
    ruleset "$REPO"
  fi
  if [ -n "$(ruleset_id "$REPO")" ] && diff <(ruleset "$SOURCE") <(ruleset "$REPO") >/dev/null; then echo "Identical to $SOURCE."; else echo "DIFFERENT from $SOURCE."; fi
  step "Read back: Pages"
  gh api "$R/pages" | jq '{status, build_type, cname, https_enforced, html_url, certificate: (.https_certificate.state // "none yet")}'
  step "Read back: deploy keys and secret names"
  gh api "$R/keys" | jq 'map({title, read_only, created_at})'
  echo "Repository secrets: $(gh api "$R/actions/secrets" --jq '[.secrets[].name] | join(", ")')"
  local name
  for name in "$ENVIRONMENT" "$CLOUDFLARE" "$TESTFLIGHT"; do
    if gh api "$R/environments/$name" >/dev/null 2>&1; then
      echo "$name environment secrets: $(gh api "$R/environments/$name/secrets" --jq '[.secrets[].name] | join(", ")')"
      echo "$name environment branches: $(gh api "$R/environments/$name/deployment-branch-policies" --jq '[.branch_policies[].name] | join(", ")')"
    else
      echo "$name environment: MISSING."
    fi
  done
  step "Read back: private vulnerability reporting"
  gh api "$R/private-vulnerability-reporting"
  echo
}

[ "${1:-}" = "--check" ] || apply
check
