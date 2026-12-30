-- Who has paid, as RevenueCat last reported it. Times are Unix seconds. No card details, ever.
-- An account marked free never needs a subscription. Set by hand.
ALTER TABLE users ADD COLUMN free INTEGER NOT NULL DEFAULT 0;
-- Test and live never share a database, so one is enough.
ALTER TABLE users ADD COLUMN stripe_customer TEXT;
-- When a payment page was last being opened, so that only one is at a time.
ALTER TABLE users ADD COLUMN checkout_at INTEGER;
-- When the person last asked for their payment to be looked up again.
ALTER TABLE users ADD COLUMN refresh_at INTEGER;

-- One row per store, so paying in one never overwrites the other.
CREATE TABLE subscriptions (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  store TEXT NOT NULL CHECK (store IN ('app_store', 'stripe')),
  sandbox INTEGER NOT NULL,
  product_id TEXT NOT NULL,
  is_trial INTEGER NOT NULL,
  period_started_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  -- Access while a failed renewal is tried again.
  grace_until INTEGER,
  -- When the payment that is failing now first failed.
  problem_since INTEGER,
  will_renew INTEGER NOT NULL,
  checked_at INTEGER NOT NULL,
  -- When RevenueCat was asked for this answer, in milliseconds. A later one is never overwritten.
  read_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, store, sandbox)
);

-- A keyed hash of each sign-in that has had a free trial. It outlives the account.
CREATE TABLE used_trials (
  identity_hash TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);

-- Contracts that people withdrew from. Written before anything is done about it, so that a refund or an
-- email that fails halfway is finished later. The row stays as long as the account, so that access can't
-- come back, and longer while money is still owed.
CREATE TABLE withdrawals (
  subscription TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  -- What to give back. Null when nothing had been paid.
  invoice TEXT,
  amount INTEGER,
  currency TEXT,
  -- 1 when something was paid, and the time to get it back is over.
  too_late INTEGER NOT NULL DEFAULT 0,
  email TEXT,
  tries INTEGER NOT NULL DEFAULT 0,
  ended_at INTEGER,
  refunded_at INTEGER,
  -- When RevenueCat was told, after the refund and the end. Until then the iPhone app can stay open.
  told_at INTEGER
);
CREATE INDEX withdrawals_user ON withdrawals (user_id);

-- Emails that EU and UK law asks for. The text goes once it is sent; the key stays so that it is sent once.
CREATE TABLE notices (
  key TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('withdrawn', 'cancelled', 'charged', 'renews')),
  -- When the thing it is about happened, and when access ends for a cancellation. For a
  -- reminder, when the payment is due.
  about_at INTEGER NOT NULL,
  ends_at INTEGER,
  -- Known at once for a withdrawal. The others are looked up when they are sent.
  email TEXT,
  body TEXT,
  created_at INTEGER NOT NULL,
  sent_at INTEGER,
  tries INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX notices_waiting ON notices (created_at) WHERE sent_at IS NULL;

-- One row for each day (UTC, counted from 1970) that an account used Pinpoints, only for counting.
CREATE TABLE user_activity_days (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  day INTEGER NOT NULL,
  PRIMARY KEY (user_id, day)
);
CREATE INDEX user_activity_day ON user_activity_days (day);
