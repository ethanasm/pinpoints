-- What we know about each website subscription besides whether it is open. Times are in milliseconds,
-- except the refund's, which is in seconds.
CREATE TABLE web_subscriptions (
  subscription TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- When all of the current period's payment was given back. Nothing opens this subscription again.
  refunded_at INTEGER,
  -- RevenueCat refuses a second request about a purchase while it works on one, so only one is sent at a
  -- time. This is until when the one being sent counts, in case it never says that it is done.
  posting_until INTEGER,
  -- Since when RevenueCat hasn't heard the latest. The hourly run tells it.
  untold_at INTEGER,
  -- Where the buyer told Stripe they live, to find a sale where the website doesn't sell. Never the address.
  country TEXT
);
CREATE INDEX web_subscriptions_user ON web_subscriptions (user_id);
CREATE INDEX web_subscriptions_untold ON web_subscriptions (untold_at) WHERE untold_at IS NOT NULL;
