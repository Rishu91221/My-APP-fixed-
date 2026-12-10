use serde::Serialize;
use sha2::{Digest, Sha256};
use sqlx::{PgPool, Row};

use crate::audit::canonical_json;
use crate::error::AppResult;

const GENESIS_HASH: &str = "GENESIS_0000000000000000000000000000000000000000000000000000000000000000";

#[derive(Serialize)]
pub struct AuditVerificationReport {
    pub valid: bool,
    pub checked_entries: usize,
    pub head_hash: String,
    pub broken_at_seq: Option<i64>,
    /// False when an anchor row is missing or reordered (its prev_anchor_id link does not match).
    pub anchor_chain_valid: bool,
}

/// Full verification: the entry hash chain and the anchor chain. `valid` is true only when both hold.
pub async fn verify_audit_chain(pool: &PgPool) -> AppResult<AuditVerificationReport> {
    let mut report = verify_entry_chain(pool).await?;
    let anchors_ok = anchor_chain_is_valid(pool).await?;
    report.anchor_chain_valid = anchors_ok;
    report.valid = report.valid && anchors_ok;

    let latest_anchored: Option<i64> = sqlx::query_scalar("SELECT MAX(end_seq) FROM merkle_anchors")
        .fetch_one(pool)
        .await?;
    let max_seq: Option<i64> = sqlx::query_scalar("SELECT MAX(seq) FROM audit_log")
        .fetch_one(pool)
        .await?;
    if let Some(anchored) = latest_anchored {
        if max_seq.unwrap_or(0) < anchored {
            report.valid = false;
            report.broken_at_seq = Some(max_seq.unwrap_or(0) + 1);
        }
    }

    Ok(report)
}

async fn verify_entry_chain(pool: &PgPool) -> AppResult<AuditVerificationReport> {
    let rows = sqlx::query(
        r#"
        SELECT seq, prev_hash, actor, action, resource, details_json, entry_hash, created_at
        FROM audit_log
        ORDER BY seq ASC
        "#,
    )
    .fetch_all(pool)
    .await?;

    let mut expected_prev = GENESIS_HASH.to_string();
    let mut head_hash = GENESIS_HASH.to_string();
    let mut checked = 0_usize;

    for r in rows {
        let seq: i64 = r.get("seq");
        let prev_hash: String = r.get("prev_hash");
        let actor: String = r.get("actor");
        let action: String = r.get("action");
        let resource: String = r.get("resource");
        let details_json: serde_json::Value = r.get("details_json");
        let entry_hash: String = r.get("entry_hash");
        let created_at: chrono::DateTime<chrono::Utc> = r.get("created_at");

        if prev_hash != expected_prev {
            return Ok(AuditVerificationReport {
                valid: false,
                checked_entries: checked,
                head_hash,
                broken_at_seq: Some(seq),
                anchor_chain_valid: true,
            });
        }

        let details_canonical = canonical_json(&details_json);
        let canonical = format!(
            "{seq}|{prev_hash}|{actor}|{action}|{resource}|{details_canonical}|{}",
            created_at.to_rfc3339()
        );
        let mut hasher = Sha256::new();
        hasher.update(canonical.as_bytes());
        let recomputed = hex::encode(hasher.finalize());

        if recomputed != entry_hash {
            return Ok(AuditVerificationReport {
                valid: false,
                checked_entries: checked,
                head_hash,
                broken_at_seq: Some(seq),
                anchor_chain_valid: true,
            });
        }

        expected_prev = entry_hash.clone();
        head_hash = entry_hash;
        checked += 1;
    }

    Ok(AuditVerificationReport {
        valid: true,
        checked_entries: checked,
        head_hash,
        broken_at_seq: None,
        anchor_chain_valid: true,
    })
}

/// Each anchor must point at the anchor before it. A deleted or reordered anchor breaks that link:
/// its successor's prev_anchor_id is set to NULL (ON DELETE SET NULL) or no longer matches.
/// Deleting the newest anchor is not detectable here; that needs an external anchor.
async fn anchor_chain_is_valid(pool: &PgPool) -> AppResult<bool> {
    let rows = sqlx::query("SELECT id, prev_anchor_id FROM merkle_anchors ORDER BY id ASC")
        .fetch_all(pool)
        .await?;
    let mut expected_prev: Option<i64> = None;
    for r in rows {
        let id: i64 = r.get("id");
        let prev: Option<i64> = r.get("prev_anchor_id");
        if prev != expected_prev {
            return Ok(false);
        }
        expected_prev = Some(id);
    }
    Ok(true)
}
