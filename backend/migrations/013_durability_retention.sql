-- Category D-11 / D-12: retention metadata + GDPR-style erasure without breaking the audit hash chain.

-- Soft-delete / redaction markers (never DELETE FROM audit_log).
ALTER TABLE operators
    ADD COLUMN IF NOT EXISTS erased_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS erase_reason TEXT;

ALTER TABLE devices
    ADD COLUMN IF NOT EXISTS erased_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS erase_reason TEXT;

ALTER TABLE loot
    ADD COLUMN IF NOT EXISTS erased_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS retain_until TIMESTAMPTZ;

ALTER TABLE tasks
    ADD COLUMN IF NOT EXISTS retain_until TIMESTAMPTZ;

-- Policy knobs as a single-row table (operators can update via migration or admin tool).
CREATE TABLE IF NOT EXISTS data_retention_policy (
    id              INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    loot_days       INT NOT NULL DEFAULT 90,
    task_result_days INT NOT NULL DEFAULT 30,
    audit_days      INT NOT NULL DEFAULT 3650,  -- audit is effectively permanent; high default
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO data_retention_policy (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- Erasure requests log (audit chain still records the action separately).
CREATE TABLE IF NOT EXISTS erasure_requests (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_type    TEXT NOT NULL,  -- operator | device | loot
    subject_id      TEXT NOT NULL,
    requested_by    TEXT NOT NULL,
    reason          TEXT,
    status          TEXT NOT NULL DEFAULT 'completed',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_loot_retain ON loot (retain_until) WHERE erased_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_tasks_retain ON tasks (retain_until);
