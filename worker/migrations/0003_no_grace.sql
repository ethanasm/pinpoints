-- A renewal whose payment fails opens nothing until it is paid.
-- A Worker from before this can't save a purchase once the column is gone. Only the private test site has run
-- one. Once people pay, drop a column in the deploy after the one that stops using it.
ALTER TABLE subscriptions DROP COLUMN grace_until;
