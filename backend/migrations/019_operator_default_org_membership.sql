-- 019_operator_default_org_membership.sql
-- Permanent fix for "operator is not a member of this organization" (403 on enroll).
-- Idempotent: safe to run on every deployment and on a fresh DB.
-- Part 1 of 2. Part 2 is the create_operator code path (handlers.rs), which
-- guarantees every FUTURE operator gets a membership at creation time.

BEGIN;

-- Ensure the default organization exists (no-op if already present).
INSERT INTO organizations (slug, name)
VALUES ('default', 'Default Organization')
ON CONFLICT (slug) DO NOTHING;

-- Backfill: every existing operator becomes a member of the default org,
-- preserving their current role. Skips rows that already exist.
INSERT INTO operator_org_memberships (operator_id, org_id, role)
SELECT o.id, org.id, COALESCE(NULLIF(o.role, ''), 'operator')
FROM operators o
CROSS JOIN organizations org
WHERE org.slug = 'default'
ON CONFLICT (operator_id, org_id) DO NOTHING;

COMMIT;
