-- Access that comes with a Vacation Price Tracker plan, kept apart from what someone bought here. One row for
-- each address that Google or Apple vouched for, by a keyed hash and never the address. Times are in seconds.
CREATE TABLE included_access (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  email_hash TEXT NOT NULL,
  -- When it ends, exactly, or 0 for none.
  until INTEGER NOT NULL DEFAULT 0,
  -- Their renewal isn't confirmed yet, so it is asked about more often.
  renewing INTEGER NOT NULL DEFAULT 0,
  -- When Vacation Price Tracker gave this answer, by its clock. An older one never replaces it.
  checked_at INTEGER NOT NULL DEFAULT 0,
  -- When it last said that access ended early, by its clock.
  revoked_at INTEGER NOT NULL DEFAULT 0,
  -- When to ask again. It says nothing about when access ends.
  next_check_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, email_hash)
);
CREATE INDEX included_access_hash ON included_access (email_hash);
CREATE INDEX included_access_next ON included_access (next_check_at) WHERE until > 0;
