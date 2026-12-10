use sha2::{Digest, Sha256};

/// Local commitment to a Merkle root and sequence range, stored in `merkle_anchors.anchor_ref`.
///
/// This alone is **not** an external trust anchor: anyone who can write the database can rewrite it.
/// External confirmation is handled by `audit::publish` (Category A):
/// - A-2 RFC 3161 TSA (`AUDIT_TSA_URL`, default FreeTSA)
/// - A-3 HTTP cross-sign (`AUDIT_CROSS_SIGN_URL`)
/// - A-1 Bitcoin OP_RETURN pending rows (`AUDIT_BITCOIN_PUBLISH=true`; broadcast needs a funded wallet worker)
/// - A-4 `anchor_publish` table + A-5 `GET /api/v1/audit/anchors/:id/published`
pub fn local_anchor_ref(merkle_root: &str, start_seq: i64, end_seq: i64) -> String {
    let mut hasher = Sha256::new();
    hasher.update(b"btc-op-return-commitment-v1:");
    hasher.update(merkle_root.as_bytes());
    hasher.update(format!(":{start_seq}:{end_seq}").as_bytes());
    format!("anchor:sha256:{}", hex::encode(hasher.finalize()))
}
