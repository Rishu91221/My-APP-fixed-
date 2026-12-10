-- Phase 7: one wrapped share per holder, and a one-time export flag per arming.

CREATE TABLE IF NOT EXISTS deadman_share_holders (
    id BIGSERIAL PRIMARY KEY,
    share_index INT NOT NULL UNIQUE,
    holder_label TEXT NOT NULL,
    wrapped_share BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE deadman_state ADD COLUMN IF NOT EXISTS shares_exported BOOLEAN NOT NULL DEFAULT FALSE;
