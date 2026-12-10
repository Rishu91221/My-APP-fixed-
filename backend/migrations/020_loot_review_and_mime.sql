-- 016_loot_review_and_mime.sql
-- Additive: real MIME + filename for loot, and a review lifecycle.
-- Existing rows are already-stored artifacts, so they default to 'kept'.
ALTER TABLE loot
    ADD COLUMN IF NOT EXISTS mime_type TEXT,
    ADD COLUMN IF NOT EXISTS filename  TEXT,
    ADD COLUMN IF NOT EXISTS review_state TEXT NOT NULL DEFAULT 'kept';

CREATE INDEX IF NOT EXISTS idx_loot_review_state ON loot (review_state);

ALTER TABLE data_retention_policy
    ADD COLUMN IF NOT EXISTS pending_hours INT NOT NULL DEFAULT 24;
