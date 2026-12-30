#!/usr/bin/env bash
# Asks for the keys the private test site needs and puts each one where it belongs: the Cloudflare token
# in GitHub's `cloudflare` environment, the rest in the `pinpoints-next` Worker. It opens the page each key
# comes from. Run it on a Mac with Node and `gh` signed in as a repo admin.
#
#   scripts/test-site-keys.sh          ask for the ones that are missing
#   scripts/test-site-keys.sh --all    ask for every one again, such as to replace a key
#
# Nothing you paste is shown, saved to a file or passed as an argument. Press Return alone to skip one.
# It refuses a live Stripe key.
set -euo pipefail
cd "$(dirname "$0")/.."

REPO=ethanasm/pinpoints
ACCOUNT=20eadc390a42cdff8f84502d5aaa2297
STRIPE=https://dashboard.stripe.com/acct_1UsBL3LcfKewUaLq/test
REVENUECAT=https://app.revenuecat.com/projects/65da6930
ALL=${1:-}

wrangler() { npx --yes wrangler@4.177.0 "$@" -c worker/wrangler.test.jsonc; }
missing() { [ "$ALL" = --all ] || ! grep -q "\"$1\"" <<< "$have"; }
put() { printf '%s' "$2" | wrangler secret put "$1" >/dev/null && echo "Saved $1."; }

# show <page> <what to do there>
show() { printf '\n%s\n  %s\n' "$2" "$1"; open "$1" 2>/dev/null || true; }

# paste <how the key starts>: leaves it in $value, empty when skipped
paste() {
  while :; do
    printf 'Paste it here (it stays hidden), then press Return: '
    IFS= read -rs value; echo
    value=$(printf '%s' "$value" | tr -d '[:space:]')
    case "$value" in ''|"$1"*) return ;; esac
    echo "That doesn't start with $1, so it isn't the right one. Try again, or press Return to skip."
  done
}

# ask <name> <how it starts> <page> <what to do there>
ask() {
  missing "$1" || { echo "$1 is already set."; return 0; }
  show "$3" "$4"
  paste "$2"
  [ -z "$value" ] || put "$1" "$value"
}

gh auth status >/dev/null 2>&1 || { echo "Sign in first with: gh auth login"; exit 1; }

show "https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=%5B%7B%22key%22%3A%22workers_scripts%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22d1%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22workers_routes%22%2C%22type%22%3A%22edit%22%7D%5D&accountId=$ACCOUNT&zoneId=all&name=Pinpoints%20test%20site" \
  "Cloudflare: the form is filled in. Create the token and copy it. (Needed on every run.)"
paste ""
[ -n "$value" ] || { echo "The rest can't be saved without it."; exit 1; }
export CLOUDFLARE_API_TOKEN=$value CLOUDFLARE_ACCOUNT_ID=$ACCOUNT
have=$(wrangler secret list) || { echo "Cloudflare didn't accept that token."; exit 1; }
printf '%s' "$value" | gh secret set CLOUDFLARE_API_TOKEN --env cloudflare --repo "$REPO"

ask GOOGLE_CLIENT_SECRET GOCSPX- "https://console.cloud.google.com/auth/clients/112603654045-i80mq1ieq5hjbqhg26om76ietv81vera.apps.googleusercontent.com?project=pinpoints-hotels" \
  'Google: press "Add secret" on this page and copy the new secret.'

if missing APPLE_PRIVATE_KEY; then
  printf '\nApple: drag the file AuthKey_9PZ67LW4G2.p8 into this window, then press Return: '
  IFS= read -r file
  # Terminal puts a backslash before spaces and a space after the name.
  file=$(printf '%s' "$file" | sed -e 's/\\\(.\)/\1/g' -e "s/^[' ]*//" -e "s/[' ]*\$//")
  if [ -z "$file" ]; then echo "Skipped."
  elif grep -q 'BEGIN PRIVATE KEY' "$file" 2>/dev/null; then put APPLE_PRIVATE_KEY "$(cat "$file")"
  else echo "That isn't a .p8 key, so APPLE_PRIVATE_KEY wasn't saved."; fi
else
  echo "APPLE_PRIVATE_KEY is already set."
fi

ask STRIPE_SECRET_KEY rk_test_ "$STRIPE/apikeys/create?name=Pinpoints%20test%20site&permissions[]=rak_checkout_session_write&permissions[]=rak_customer_write&permissions[]=rak_customer_portal_write&permissions[]=rak_subscription_write&permissions[]=rak_charge_write&permissions[]=rak_product_read&permissions[]=rak_plan_read&permissions[]=rak_invoice_read&permissions[]=rak_payment_intent_read" \
  'Stripe, test mode: the form is filled in. Press "Create key" and copy it.'
ask STRIPE_WEBHOOK_SECRET whsec_ "$STRIPE/workbench/webhooks/we_1UsRD3LcfKewUaLqbHsBV36M" \
  'Stripe again: reveal the "Signing secret" and copy it.'
ask REVENUECAT_SECRET_KEY sk_ "$REVENUECAT/api-keys" \
  "RevenueCat: make a new secret key, version 1, and copy it."

HOOK=$REVENUECAT/integrations/webhooks/whintgr6de9bcaaa3ff44648bedda4ca6cdf08d
if missing REVENUECAT_WEBHOOK_AUTH; then
  auth=$(openssl rand -hex 32)
  put REVENUECAT_WEBHOOK_AUTH "$auth"
  printf '%s' "$auth" | pbcopy
  show "$HOOK" 'RevenueCat again: a password I just made is on your clipboard. Paste it into "Authorization header" and save.'
  printf 'Press Return when it is saved: '; read -r _
else
  echo "REVENUECAT_WEBHOOK_AUTH is already set."
fi
ask REVENUECAT_WEBHOOK_SIGNING_SECRET "" "$HOOK" \
  "Same page: turn on HMAC signing and copy the secret, which it shows once."
ask RESEND_API_KEY re_ "https://resend.com/api-keys" \
  'Resend: make a key called "Pinpoints test site" with sending access only, and copy it.'

pbcopy < /dev/null
have=$(wrangler secret list)
ALL=
left=
for name in GOOGLE_CLIENT_SECRET APPLE_PRIVATE_KEY STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET REVENUECAT_SECRET_KEY \
  REVENUECAT_WEBHOOK_AUTH REVENUECAT_WEBHOOK_SIGNING_SECRET RESEND_API_KEY; do
  if missing "$name"; then left="$left $name"; fi
done
echo
if [ -n "$left" ]; then echo "Still missing:$left. Run this again to add them."; else echo "All set."; fi
gh workflow run deploy-test.yml --repo "$REPO" --ref main && echo "The test site is being deployed: https://pinpoints-next.ethanasm.me"
