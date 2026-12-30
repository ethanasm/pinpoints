-- A renewal whose payment fails opens nothing until it is paid.
ALTER TABLE subscriptions DROP COLUMN grace_until;
