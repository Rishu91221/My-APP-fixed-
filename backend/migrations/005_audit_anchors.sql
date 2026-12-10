CREATE TABLE IF NOT EXISTS merkle_anchors (
    id BIGSERIAL PRIMARY KEY,
    root_hash TEXT NOT NULL UNIQUE,
    leaf_count INT NOT NULL,
    start_seq BIGINT NOT NULL,
    end_seq BIGINT NOT NULL,
    anchor_ref TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS merkle_proofs (
    id BIGSERIAL PRIMARY KEY,
    anchor_id BIGINT NOT NULL REFERENCES merkle_anchors(id) ON DELETE CASCADE,
    audit_seq BIGINT NOT NULL,
    proof_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
