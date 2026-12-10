-- Enterprise MDM integrity: signed policy versions, security incidents, command accountability enrichment.

CREATE TABLE IF NOT EXISTS mdm_policies (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          TEXT NOT NULL DEFAULT 'default',
    name            TEXT NOT NULL,
    policy_type     TEXT NOT NULL,
    version         BIGINT NOT NULL DEFAULT 1,
    canonical_body  TEXT NOT NULL,
    body_json       JSONB NOT NULL,
    body_sha256     TEXT NOT NULL,
    signature_hex   TEXT,
    signed_by       TEXT,
    created_by      TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    superseded_by   UUID REFERENCES mdm_policies(id),
    active          BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (org_id, name, version)
);

CREATE INDEX IF NOT EXISTS idx_mdm_policies_org_name ON mdm_policies(org_id, name, active);

CREATE TABLE IF NOT EXISTS mdm_policy_assignments (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    policy_id       UUID NOT NULL REFERENCES mdm_policies(id),
    device_id       UUID,
    group_id        TEXT,
    assigned_by     TEXT NOT NULL,
    assigned_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_at      TIMESTAMPTZ,
    status          TEXT NOT NULL DEFAULT 'assigned'
);

CREATE INDEX IF NOT EXISTS idx_mdm_policy_assign_device ON mdm_policy_assignments(device_id);

CREATE TABLE IF NOT EXISTS security_incidents (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    severity        TEXT NOT NULL,
    category        TEXT NOT NULL,
    title           TEXT NOT NULL,
    details_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
    evidence_ref    TEXT,
    status          TEXT NOT NULL DEFAULT 'open',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at     TIMESTAMPTZ,
    resolved_by     TEXT
);

CREATE INDEX IF NOT EXISTS idx_security_incidents_status ON security_incidents(status, severity);

CREATE TABLE IF NOT EXISTS device_compliance_history (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    device_id       UUID NOT NULL,
    snapshot_json   JSONB NOT NULL,
    compliant       BOOLEAN NOT NULL DEFAULT FALSE,
    recorded_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_device_compliance_history_device ON device_compliance_history(device_id, recorded_at DESC);

-- Prevent ordinary role from deleting audit_log via app path is application-enforced;
-- DB trigger blocks DELETE/UPDATE on audit_log for non-superuser app roles when possible.
CREATE OR REPLACE FUNCTION audit_log_immutable()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only: % not permitted', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_log_no_update ON audit_log;
CREATE TRIGGER trg_audit_log_no_update
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_immutable();
