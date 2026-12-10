-- Category A-4: external publication record for merkle anchors.
-- Each row is one attempt/confirmation of publishing an anchor outside this control plane.

CREATE TABLE IF NOT EXISTS anchor_publish (
    id              BIGSERIAL PRIMARY KEY,
    anchor_id       BIGINT NOT NULL REFERENCES merkle_anchors(id) ON DELETE CASCADE,
    -- tsa | bitcoin_op_return | http_cross_sign | local_only
    channel         TEXT NOT NULL,
    -- Opaque locator: TSA response id, Bitcoin txid, remote URL receipt, etc.
    external_ref    TEXT,
    -- Bitcoin tx hash, TSA serial, or remote receipt id
    tx_hash_or_tsr  TEXT,
    -- pending | submitted | confirmed | failed
    status          TEXT NOT NULL DEFAULT 'pending',
    error_message   TEXT,
    published_at    TIMESTAMPTZ,
    confirmed_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_anchor_publish_anchor ON anchor_publish (anchor_id);
CREATE INDEX IF NOT EXISTS idx_anchor_publish_status ON anchor_publish (status) WHERE status IN ('pending', 'submitted', 'failed');
CREATE UNIQUE INDEX IF NOT EXISTS idx_anchor_publish_channel_unique
    ON anchor_publish (anchor_id, channel)
    WHERE status IN ('pending', 'submitted', 'confirmed');

COMMENT ON TABLE anchor_publish IS 'External trust anchors: TSA tokens, OP_RETURN txids, or cross-host receipts for merkle_anchors';
