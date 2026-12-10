-- MFA setup: a regenerated secret is staged in mfa_pending_secret and becomes active only after a code from it is confirmed.
-- mfa_last_step records the last accepted TOTP step, so a code cannot be replayed.
ALTER TABLE operators ADD COLUMN IF NOT EXISTS mfa_pending_secret TEXT;
ALTER TABLE operators ADD COLUMN IF NOT EXISTS mfa_last_step BIGINT NOT NULL DEFAULT -1;
