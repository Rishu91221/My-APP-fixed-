-- Phase 6: audit chain integrity.

-- Deterministic JSON text the entry hash is computed over (see audit::canonical_json).
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS details_canonical TEXT;

-- Each anchor points at the anchor before it. Deleting an anchor nulls its successor's link (detectable).
ALTER TABLE merkle_anchors
    ADD COLUMN IF NOT EXISTS prev_anchor_id BIGINT REFERENCES merkle_anchors(id) ON DELETE SET NULL;

-- Upgrade path: link existing anchors in id order so the anchor-chain check passes on existing databases.
UPDATE merkle_anchors a
SET prev_anchor_id = (SELECT MAX(b.id) FROM merkle_anchors b WHERE b.id < a.id)
WHERE a.prev_anchor_id IS NULL;

-- Idempotent anchoring: one proof per (anchor, audit row). Remove any duplicates left by earlier runs first.
DELETE FROM merkle_proofs p
USING merkle_proofs q
WHERE p.anchor_id = q.anchor_id AND p.audit_seq = q.audit_seq AND p.id > q.id;

CREATE UNIQUE INDEX IF NOT EXISTS merkle_proofs_anchor_seq_uniq ON merkle_proofs (anchor_id, audit_seq);
