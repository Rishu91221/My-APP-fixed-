-- Clarify naming: the column has always stored hex-encoded raw secret bytes (not base32).
-- Base32 is only used when presenting the secret to authenticator apps (otpauth URI).
-- Safe rename with dual-read compatibility: application code accepts either column name during rollout.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'operators' AND column_name = 'mfa_secret_b32'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'operators' AND column_name = 'mfa_secret_hex'
  ) THEN
    ALTER TABLE operators RENAME COLUMN mfa_secret_b32 TO mfa_secret_hex;
  END IF;
END $$;

COMMENT ON COLUMN operators.mfa_secret_hex IS
  'Hex-encoded TOTP shared secret (20 raw bytes as 40 hex chars). Base32 form is derived at display time only.';
