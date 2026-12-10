# Threat model (STRIDE summary)

## Assets
- Operator credentials & MFA secrets
- Device HMAC / X3DH keys / ratchets
- Loot ciphertext + DEKs
- Audit hash chain integrity
- Master key

## Trust boundaries
- Operator browser → API (TLS, JWT+MFA)
- Device agent → API (HMAC headers, ratchet)
- API → Postgres/Redis/NATS/S3 (private network / mTLS preferred)

## STRIDE
| Threat | Mitigation |
|--------|------------|
| Spoofing | JWT aud/iss, device HMAC, optional Play Integrity |
| Tampering | Audit hash chain, external anchors, APK cert pin |
| Repudiation | Audit log + export bundle hash |
| Info disclosure | Envelope encryption, loot DEK wrap, CSP |
| Denial of service | Rate limits, timeouts, body limits |
| Elevation | RBAC, destructive MFA + confirmation_token, break-glass audited |

## Residual risks
- Play Integrity requires Google project configuration
- Compromised operator MFA device
- Physical access to master key without escrow discipline
