#!/usr/bin/env bash
# Asks for the keys the servers need and puts each one where it belongs: the Cloudflare token in GitHub's
# `cloudflare` environment, Google's and Apple's in both Workers (`pinpoints`, the live site, and
# `pinpoints-next`, the private test site), and the payment ones in one of them: test keys in the test site's,
# and with `live`, live keys in the live site's.
# Sign-in comes first, and it is fine to stop after it. It opens the page each key
# comes from. Run it on a Mac with Node and `gh` signed in as a repo admin.
#
#   scripts/test-site-keys.sh                      ask for the ones that are missing
#   scripts/test-site-keys.sh STRIPE_SECRET_KEY    replace this one (or several)
#   scripts/test-site-keys.sh live                 ask for the live site's five payment keys instead
#   scripts/test-site-keys.sh live STRIPE_SECRET_KEY
#
# Nothing you paste is shown, saved to a file or passed as an argument. Press Return alone to skip one.
# It refuses a live Stripe key for the test site and a test one for the live site.
set -euo pipefail
cd "$(dirname "$0")/.."
# Not whatever the shell it runs in may have exported: these say which site a key goes to.
CONFIG='' SKIP=''

REPO=ethanasm/pinpoints
ACCOUNT=20eadc390a42cdff8f84502d5aaa2297
ZONE=3e49ad647d15aabdff2a3cb49b925e6f
REVENUECAT=https://app.revenuecat.com/projects/65da6930
PAYMENT="STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET REVENUECAT_SECRET_KEY REVENUECAT_WEBHOOK_AUTH REVENUECAT_WEBHOOK_SIGNING_SECRET"
if [ "${1:-}" = live ]; then
  shift
  LIVE=1 SITE=pinpoints STRIPE=https://dashboard.stripe.com/acct_1UsGMSLoLiMZlFnn STRIPE_KEY=rk_live_
  STRIPE_HOOK=we_1UsVXILoLiMZlFnn9gwV66Iz REVENUECAT_HOOK=whintgrb7908ba5e48b48f0b5bb309a3f739286
else
  LIVE='' SITE=pinpoints-next STRIPE=https://dashboard.stripe.com/acct_1UsBL3LcfKewUaLq/test STRIPE_KEY=rk_test_
  STRIPE_HOOK=we_1UsRD3LcfKewUaLqbHsBV36M REVENUECAT_HOOK=whintgr6de9bcaaa3ff44648bedda4ca6cdf08d
fi
NAMES="GOOGLE_CLIENT_SECRET APPLE_PRIVATE_KEY STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET REVENUECAT_SECRET_KEY
REVENUECAT_WEBHOOK_AUTH REVENUECAT_WEBHOOK_SIGNING_SECRET AXIOM_TOKEN RESEND_API_KEY"
# Sign-in's keys go to both sites at once, so there is no live version of asking for them.
[ -z "$LIVE" ] || NAMES=$PAYMENT
for name in "$@"; do
  grep -qw -- "$name" <<< "$NAMES" || { printf "There is no key called %s. They are:\n%s\n" "$name" "$NAMES"; exit 1; }
done
ONLY=" $* "

# A generated password is on the clipboard for a while, and stopping at a hidden prompt leaves typing hidden.
clear_clipboard() { pbcopy < /dev/null 2>/dev/null || true; }
trap 'clear_clipboard; [ ! -t 0 ] || stty echo' EXIT
trap 'echo; exit 130' INT TERM

wrangler() { npx --yes wrangler@4.177.0 "$@" -c "${CONFIG:-worker/wrangler.test.jsonc}"; }
live() { CONFIG=worker/wrangler.jsonc wrangler "$@"; }
both() { case "$1" in GOOGLE_CLIENT_SECRET|APPLE_PRIVATE_KEY|AXIOM_TOKEN|TEST_PEOPLE) return 0 ;; *) return 1 ;; esac; }
missing() {
  if [ -n "$LIVE" ]; then ! grep -q "\"$1\"" <<< "$have_live"; return; fi
  ! grep -q "\"$1\"" <<< "$have" || { both "$1" && ! grep -q "\"$1\"" <<< "$have_live"; }
}
list() {
  have=$(wrangler secret list) || return 1
  if ! have_live=$(live secret list 2>&1); then
    # It doesn't exist before its first key or deploy, and then it has none.
    case "$have_live" in *'Worker "pinpoints" not found'*) have_live= ;; *) printf '%s\n' "$have_live"; return 1 ;; esac
  fi
}
# Whether to ask for this one, and says why not.
wanted() {
  if [ "$ONLY" != "  " ]; then case "$ONLY" in *" $1 "*) return 0 ;; *) return 1 ;; esac; fi
  missing "$1" || { echo "$1 is already set."; return 1; }
}
put() {
  if [ -n "$LIVE" ]; then
    printf '%s' "$2" | live secret put "$1" >/dev/null || { echo "Couldn't save $1. Run: scripts/test-site-keys.sh live $1"; exit 1; }
    echo "Saved $1 on the live site."
    return
  fi
  { printf '%s' "$2" | wrangler secret put "$1" >/dev/null && { ! both "$1" || printf '%s' "$2" | live secret put "$1" >/dev/null; }; } \
    || { echo "Couldn't save $1. Run: scripts/test-site-keys.sh $1"; exit 1; }
  echo "Saved $1."
}

# show <page> <what to do there>
show() { printf '\n%s\n  %s\n' "$2" "$1"; open "$1" 2>/dev/null || true; }

# paste <how the key starts>: leaves it in $value, empty when skipped
paste() {
  while :; do
    printf 'Paste it here (it stays hidden), then press Return: '
    IFS= read -rs value; echo
    value=$(printf '%s' "$value" | tr -d '[:space:]')
    case "$value" in
      '') return ;;
      "$STRIPE_KEY"*) [ "$1" != "$STRIPE_KEY" ] || return 0 ;;
    esac
    case "$value" in
      # Stripe's keys start the same way as RevenueCat's.
      sk_live_*|sk_test_*|rk_live_*|rk_test_*) echo "That's a Stripe key that doesn't belong here. Try again, or press Return to skip." ;;
      "$1"*) return ;;
      *) echo "That doesn't start with $1, so it isn't the right one. Try again, or press Return to skip." ;;
    esac
  done
}

# ask <name> <how it starts> <page> <what to do there>
ask() {
  wanted "$1" || return 0
  show "$3" "$4"
  paste "$2"
  [ -z "$value" ] || put "$1" "$value"
}

gh auth status >/dev/null 2>&1 || { echo "Sign in first with: gh auth login"; exit 1; }

show "https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=%5B%7B%22key%22%3A%22workers_scripts%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22d1%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22workers_routes%22%2C%22type%22%3A%22edit%22%7D%5D&accountId=$ACCOUNT&zoneId=$ZONE&name=Pinpoints%20test%20site" \
  "Cloudflare: the form is filled in. If it says All zones, pick ethanasm.me instead. Create the token and copy it. Every run needs a new one, so delete any older \"Pinpoints test site\" token there."
paste ""
[ -n "$value" ] || { echo "The rest can't be saved without it."; exit 1; }
export CLOUDFLARE_API_TOKEN=$value CLOUDFLARE_ACCOUNT_ID=$ACCOUNT
list || { echo "Couldn't read which keys are set; the reason is above."; exit 1; }
printf '%s' "$value" | gh secret set CLOUDFLARE_API_TOKEN --env cloudflare --repo "$REPO"

[ -n "$LIVE" ] || ask GOOGLE_CLIENT_SECRET GOCSPX- "https://console.cloud.google.com/auth/clients/112603654045-i80mq1ieq5hjbqhg26om76ietv81vera.apps.googleusercontent.com?project=pinpoints-hotels" \
  'Google: 1. Under "Authorized redirect URIs" add https://pinpoints.ethanasm.me/api/auth/callback/google and press Save.
  2. Then press "Add secret" on the same page and copy the new secret.'

if [ -z "$LIVE" ] && wanted APPLE_PRIVATE_KEY; then
  printf '\nApple: find the file AuthKey_9PZ67LW4G2.p8 on your Mac.\n'
  while :; do
    printf 'Drag it into this window (nothing will show), then press Return: '
    IFS= read -rs file; echo
    case "$file" in *-----BEGIN*)
      # The key itself was pasted: drop its other lines, so that they don't answer the next question.
      while IFS= read -rs -t 1 _; do :; done
      echo "That's the key's text. Drag the file itself."; continue ;;
    esac
    # Terminal puts a backslash before spaces and a space after the name.
    file=$(printf '%s' "$file" | sed -e 's/\\\(.\)/\1/g' -e 's/^ *//' -e 's/ *$//')
    [ -n "$file" ] || break
    if [ "$(basename -- "$file")" = AuthKey_9PZ67LW4G2.p8 ] && grep -q 'BEGIN PRIVATE KEY' "$file" 2>/dev/null; then
      put APPLE_PRIVATE_KEY "$(cat "$file")"; break
    fi
    echo "That isn't AuthKey_9PZ67LW4G2.p8. Try again, or press Return to skip."
  done
fi

[ -n "$LIVE" ] || ask AXIOM_TOKEN xaat- "https://app.axiom.co/settings/api-tokens" \
  'Axiom: make an API token called "Pinpoints" that can only ingest, and only into apps-prod, and copy it.'

if [ "$ONLY" = "  " ] && [ -z "$LIVE" ]; then
  printf '\nThat was sign-in and logging. Next come the payment keys for the test site, about 5 more.\nPress Return to go on, or type n and press Return to stop here: '
  read -r answer
  case "$answer" in n|N|no) SKIP=1 ;; esac
fi
if [ -z "${SKIP:-}" ]; then
ask STRIPE_SECRET_KEY "$STRIPE_KEY" "$STRIPE/apikeys/create?name=$SITE&permissions[]=rak_checkout_session_write&permissions[]=rak_customer_write&permissions[]=rak_customer_portal_write&permissions[]=rak_subscription_write&permissions[]=rak_charge_read&permissions[]=rak_product_read&permissions[]=rak_plan_read&permissions[]=rak_invoice_read&permissions[]=rak_payment_intent_read" \
  'Stripe: the form is filled in. Press "Create key" and copy it.'
ask STRIPE_WEBHOOK_SECRET whsec_ "$STRIPE/workbench/webhooks/$STRIPE_HOOK" \
  'Stripe again: reveal the "Signing secret" and copy it.'
ask REVENUECAT_SECRET_KEY sk_ "$REVENUECAT/api-keys" \
  "RevenueCat: make a new secret key, version 1, called $SITE, and copy it."

HOOK=$REVENUECAT/integrations/webhooks/$REVENUECAT_HOOK
if wanted REVENUECAT_WEBHOOK_AUTH; then
  auth=$(openssl rand -hex 32)
  printf '%s' "$auth" | pbcopy
  show "$HOOK" 'RevenueCat again: a password I just made is on your clipboard. Paste it into "Authorization header" and save.'
  printf 'Type y and press Return once it is saved there, or press Return to skip: '
  read -r answer
  clear_clipboard
  # Only now, so that the two sides never hold different ones.
  case "$answer" in y|Y|yes) put REVENUECAT_WEBHOOK_AUTH "$auth" ;; *) echo "Skipped, so nothing was saved here." ;; esac
fi
ask REVENUECAT_WEBHOOK_SIGNING_SECRET "" "$HOOK" \
  "Same page: turn on HMAC signing and copy the secret, which it shows once."
# Only the EU and UK need it, and the site isn't sold there for now.
[ -n "$LIVE" ] || [ "$ONLY" = "  " ] || ask RESEND_API_KEY re_ "https://resend.com/api-keys" \
  'Resend: make a key called "Pinpoints test site" with sending access only, and copy it.'

fi

list
left=
for name in $NAMES; do
  if [ "$name" != RESEND_API_KEY ] && missing "$name"; then left="$left $name"; fi
done
echo
if [ -n "$left" ]; then echo "Still missing:$left. Run this again to add them. Everything else is saved."; else echo "All set."; fi
if [ -z "$LIVE" ] && missing TEST_PEOPLE; then echo "Nobody can sign in to one of the two sites yet: a Worker has no TEST_PEOPLE secret, the addresses allowed in."; fi
if [ -n "$LIVE" ]; then
  echo "Paying also needs both live webhooks switched on, at Stripe and at RevenueCat. They stay off until the test site has been tried."
fi
if gh workflow run deploy-test.yml --repo "$REPO" --ref main; then
  echo "Both sites are being deployed. The test site is at https://pinpoints-next.ethanasm.me"
else
  echo "The keys are saved, but the deploy didn't start. It runs after the next merge to main."
fi
