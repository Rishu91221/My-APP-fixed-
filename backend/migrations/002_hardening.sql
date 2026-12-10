CREATE TABLE IF NOT EXISTS revoked_tokens (
    jti TEXT PRIMARY KEY,
    revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS system_policies (
    policy_key TEXT PRIMARY KEY,
    policy_value JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS deadman_state (
    id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    armed BOOLEAN NOT NULL DEFAULT FALSE,
    triggered BOOLEAN NOT NULL DEFAULT FALSE,
    threshold INT NOT NULL DEFAULT 3,
    total_shares INT NOT NULL DEFAULT 5,
    secret_sha256 TEXT NOT NULL DEFAULT '',
    shares_enc BYTEA,
    heartbeat_interval_sec BIGINT NOT NULL DEFAULT 43200,
    last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO deadman_state (id, armed, triggered) VALUES (1, FALSE, FALSE)
ON CONFLICT (id) DO NOTHING;
