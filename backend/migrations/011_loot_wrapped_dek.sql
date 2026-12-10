-- Phase 8: each loot row records the wrapped DEK of its object. The object header carries the same wrapped DEK.
ALTER TABLE loot ADD COLUMN IF NOT EXISTS wrapped_dek BYTEA;

-- Fresh databases get NOT NULL. Databases with existing rows keep it nullable, because those rows have no DEK
-- recorded and cannot be re-wrapped without the plaintext.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM loot WHERE wrapped_dek IS NULL) THEN
        ALTER TABLE loot ALTER COLUMN wrapped_dek SET NOT NULL;
    END IF;
END $$;

-- Completion retries must not create a second loot row for the same object.
CREATE UNIQUE INDEX IF NOT EXISTS loot_object_key_uniq ON loot (object_key);
