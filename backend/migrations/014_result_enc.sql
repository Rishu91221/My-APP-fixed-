-- Task results are stored wrapped under the master key (result_enc). result_json is kept only so that
-- rows written before this migration stay readable; new writes set it to NULL.
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS result_enc BYTEA;
