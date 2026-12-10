-- Multi-tenant orgs, dual-control approvals, geofences, EMM/zero-touch config placeholders.

CREATE TABLE IF NOT EXISTS organizations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug            TEXT NOT NULL UNIQUE,
    name            TEXT NOT NULL,
    active          BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO organizations (slug, name)
VALUES ('default', 'Default Organization')
ON CONFLICT (slug) DO NOTHING;

CREATE TABLE IF NOT EXISTS operator_org_memberships (
    operator_id     UUID NOT NULL,
    org_id          UUID NOT NULL REFERENCES organizations(id),
    role            TEXT NOT NULL DEFAULT 'operator',
    PRIMARY KEY (operator_id, org_id)
);

ALTER TABLE devices ADD COLUMN IF NOT EXISTS org_id UUID;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS org_id UUID;
ALTER TABLE mdm_policies ADD COLUMN IF NOT EXISTS org_uuid UUID;

CREATE TABLE IF NOT EXISTS approval_requests (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID,
    action          TEXT NOT NULL,
    resource        TEXT NOT NULL,
    payload_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
    requested_by    TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'pending',
    required_approvals INT NOT NULL DEFAULT 1,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at      TIMESTAMPTZ,
    executed_at     TIMESTAMPTZ,
    correlation_id  TEXT
);

CREATE TABLE IF NOT EXISTS approval_decisions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id      UUID NOT NULL REFERENCES approval_requests(id),
    decided_by      TEXT NOT NULL,
    decision        TEXT NOT NULL,
    note            TEXT,
    decided_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (request_id, decided_by)
);

CREATE TABLE IF NOT EXISTS geofences (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID,
    name            TEXT NOT NULL,
    lat             DOUBLE PRECISION NOT NULL,
    lon             DOUBLE PRECISION NOT NULL,
    radius_m        DOUBLE PRECISION NOT NULL,
    active          BOOLEAN NOT NULL DEFAULT TRUE,
    on_exit_action  TEXT NOT NULL DEFAULT 'alert',
    created_by      TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS geofence_device_bindings (
    geofence_id     UUID NOT NULL REFERENCES geofences(id) ON DELETE CASCADE,
    device_id       UUID NOT NULL,
    PRIMARY KEY (geofence_id, device_id)
);

CREATE TABLE IF NOT EXISTS geofence_events (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    geofence_id     UUID NOT NULL,
    device_id       UUID NOT NULL,
    event_type      TEXT NOT NULL,
    lat             DOUBLE PRECISION,
    lon             DOUBLE PRECISION,
    recorded_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS emm_config (
    org_id          UUID PRIMARY KEY,
    enterprise_id   TEXT,
    service_account_json_enc BYTEA,
    play_iframe_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS zerotouch_config (
    org_id          UUID PRIMARY KEY,
    customer_id     TEXT,
    service_account_json_enc BYTEA,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS work_profile_policies (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID,
    name            TEXT NOT NULL,
    body_json       JSONB NOT NULL,
    active          BOOLEAN NOT NULL DEFAULT TRUE,
    created_by      TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
