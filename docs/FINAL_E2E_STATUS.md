# Final E2E status

## Sync
- Android commandName set, backend CAPABILITY_ALLOWLIST, dashboard CAPABILITY_ALLOWLIST: **aligned (120)**.

## Merged from mdm-final-fixed
- DeviceOwnerHelper (install status helper)
- do_install_status module
- mdm_policy_apply + ProfileOwnerPolicyManager (signed policy apply)
- Expanded Device Owner page + policy.rs + routes

## Encryption / integrity (platform)
- Device channel: existing ratchet / result encryption migrations
- Audit: hash-chained append-only log
- MDM policies: SHA-256 + optional Ed25519 verify on device (`mdm_policy_apply`)
- Dashboard/API: TLS in deployment; JWT + MFA for destructive ops

## Operator note
Set `mdm_policy_ed25519_public_key_hex` in Android strings to the server signing public key before relying on signed policy apply.
