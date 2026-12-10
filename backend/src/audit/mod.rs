pub mod blockchain;
pub mod forward;
pub mod merkle;
pub mod publish;
pub mod verify;

use chrono::{Timelike, Utc};
use serde_json::Value;
use sha2::{Digest, Sha256};
use sqlx::{PgPool, Row};
use std::sync::Arc;
use std::time::Duration;
use tokio::time;
use tracing::{error, info};

use crate::error::AppResult;
use crate::state::AppState;

const GENESIS_HASH: &str =
    "GENESIS_0000000000000000000000000000000000000000000000000000000000000000";

/// Deterministic JSON text: object keys sorted at every depth, no insignificant whitespace.
/// Hashing this instead of the raw value means the hash does not depend on serde_json's map type
/// (BTreeMap or insertion-ordered, which a dependency's feature flags can switch) or on how Postgres JSONB
/// returns keys when the row is read back.
pub fn canonical_json(value: &Value) -> String {
    match value {
        Value::Object(map) => {
            let mut entries: Vec<(&String, &Value)> = map.iter().collect();
            entries.sort_by(|a, b| a.0.cmp(b.0));
            let parts: Vec<String> = entries
                .into_iter()
                .map(|(k, v)| {
                    let key = serde_json::to_string(k).unwrap_or_else(|_| "\"\"".to_string());
                    format!("{key}:{}", canonical_json(v))
                })
                .collect();
            format!("{{{}}}", parts.join(","))
        }
        Value::Array(items) => {
            let parts: Vec<String> = items.iter().map(canonical_json).collect();
            format!("[{}]", parts.join(","))
        }
        other => serde_json::to_string(other).unwrap_or_else(|_| "null".to_string()),
    }
}

pub async fn record_event(
    pool: &PgPool,
    actor: &str,
    action: &str,
    resource: &str,
    details_json: Value,
) -> AppResult<i64> {
    let mut tx = pool.begin().await?;

    let prev_row = sqlx::query(
        "SELECT seq, entry_hash FROM audit_log ORDER BY seq DESC LIMIT 1 FOR UPDATE",
    )
    .fetch_optional(&mut *tx)
    .await?;

    let (next_seq, prev_hash) = match prev_row {
        Some(r) => {
            let last_seq: i64 = r.get("seq");
            let last_hash: String = r.get("entry_hash");
            (last_seq + 1, last_hash)
        }
        None => (1_i64, GENESIS_HASH.to_string()),
    };

    // Postgres TIMESTAMPTZ keeps microseconds only, so hash the same truncated value
    // the verifier will read back.
    let created_at = {
        let now = Utc::now();
        now.with_nanosecond(now.nanosecond() / 1000 * 1000).unwrap_or(now)
    };
    let details_canonical = canonical_json(&details_json);
    let canonical = format!(
        "{next_seq}|{prev_hash}|{actor}|{action}|{resource}|{details_canonical}|{}",
        created_at.to_rfc3339()
    );

    let mut hasher = Sha256::new();
    hasher.update(canonical.as_bytes());
    let entry_hash = hex::encode(hasher.finalize());

    sqlx::query(
        r#"
        INSERT INTO audit_log (seq, prev_hash, actor, action, resource, details_json, details_canonical, entry_hash, anchored, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE, $9)
        "#,
    )
    .bind(next_seq)
    .bind(&prev_hash)
    .bind(actor)
    .bind(action)
    .bind(resource)
    .bind(&details_json)
    .bind(&details_canonical)
    .bind(&entry_hash)
    .bind(created_at)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;
    Ok(next_seq)
}

pub async fn run_anchor_worker(
    state: Arc<AppState>,
    interval: Duration,
    shutdown: tokio_util::sync::CancellationToken,
) {
    let mut ticker = time::interval(interval);
    loop {
        tokio::select! {
            _ = shutdown.cancelled() => break,
            _ = ticker.tick() => {}
        }
        if let Err(err) = anchor_pending_entries(&state).await {
            error!("Audit Merkle anchor worker error: {err}");
        }
        if let Err(err) = publish::process_pending_publishes(&state).await {
            error!("Audit external publish worker error: {err}");
        }
        if let Err(err) = backfill_legacy_proofs(&state).await {
            error!("Merkle proof backfill error: {err}");
        }
    }
}

/// Rewrites proofs stored in the old format (bare hashes) into the positioned format.
/// A batch is rewritten only when its leaves recompute to the stored root.
pub async fn backfill_legacy_proofs(state: &AppState) -> AppResult<u64> {
    let anchors = sqlx::query(
        "SELECT a.id, a.root_hash, a.leaf_count, a.start_seq, a.end_seq FROM merkle_anchors a WHERE EXISTS (SELECT 1 FROM merkle_proofs p WHERE p.anchor_id = a.id AND jsonb_typeof(p.proof_json -> 0) = 'string')",
    )
    .fetch_all(&state.db)
    .await?;
    let mut rewritten: u64 = 0;
    for a in anchors {
        let anchor_id: i64 = a.get("id");
        let root_hash: String = a.get("root_hash");
        let leaf_count: i32 = a.get("leaf_count");
        let start_seq: i64 = a.get("start_seq");
        let end_seq: i64 = a.get("end_seq");
        let rows = sqlx::query(
            "SELECT seq, entry_hash FROM audit_log WHERE seq BETWEEN $1 AND $2 ORDER BY seq ASC",
        )
        .bind(start_seq)
        .bind(end_seq)
        .fetch_all(&state.db)
        .await?;
        let leaves: Vec<String> = rows.iter().map(|r| r.get::<String, _>("entry_hash")).collect();
        if leaves.len() as i32 != leaf_count || merkle::compute_merkle_root(&leaves) != root_hash {
            error!("Merkle proof backfill skipped anchor {anchor_id}: leaves do not match stored root");
            continue;
        }
        for (idx, r) in rows.iter().enumerate() {
            let seq: i64 = r.get("seq");
            let proof = merkle::build_inclusion_proof_nodes(&leaves, idx);
            let res = sqlx::query(
                "UPDATE merkle_proofs SET proof_json = $1 WHERE anchor_id = $2 AND audit_seq = $3",
            )
            .bind(serde_json::to_value(&proof).unwrap_or_else(|_| serde_json::json!([])))
            .bind(anchor_id)
            .bind(seq)
            .execute(&state.db)
            .await?;
            rewritten += res.rows_affected();
        }
    }
    Ok(rewritten)
}

pub async fn anchor_pending_entries(state: &AppState) -> AppResult<Option<String>> {
    let last_anchored_seq: i64 = sqlx::query_scalar(
        "SELECT COALESCE(MAX(end_seq), 0) FROM merkle_anchors",
    )
    .fetch_one(&state.db)
    .await?;

    let rows = sqlx::query(
        "SELECT seq, entry_hash FROM audit_log WHERE seq > $1 ORDER BY seq ASC LIMIT 512",
    )
    .bind(last_anchored_seq)
    .fetch_all(&state.db)
    .await?;

    if rows.is_empty() {
        return Ok(None);
    }

    let start_seq: i64 = rows.first().unwrap().get("seq");
    let end_seq: i64 = rows.last().unwrap().get("seq");
    let leaves: Vec<String> = rows.iter().map(|r| r.get::<String, _>("entry_hash")).collect();
    let leaf_count = leaves.len() as i32;

    let root_hash = merkle::compute_merkle_root(&leaves);
    let anchor_ref = blockchain::local_anchor_ref(&root_hash, start_seq, end_seq);

    // Each anchor links to the one before it, so removing or reordering an anchor row is detectable.
    let prev_anchor_id: Option<i64> = sqlx::query_scalar("SELECT MAX(id) FROM merkle_anchors")
        .fetch_one(&state.db)
        .await?;

    let anchor_id: i64 = sqlx::query_scalar(
        r#"
        INSERT INTO merkle_anchors (root_hash, leaf_count, start_seq, end_seq, anchor_ref, prev_anchor_id)
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (root_hash) DO UPDATE SET anchor_ref = EXCLUDED.anchor_ref
        RETURNING id
        "#,
    )
    .bind(&root_hash)
    .bind(leaf_count)
    .bind(start_seq)
    .bind(end_seq)
    .bind(&anchor_ref)
    .bind(prev_anchor_id)
    .fetch_one(&state.db)
    .await?;
    metrics::counter!("platform_audit_anchors_total").increment(1);
    metrics::counter!("platform_audit_entries_anchored_total").increment(leaves.len() as u64);

    for (idx, r) in rows.iter().enumerate() {
        let seq: i64 = r.get("seq");
        let proof = merkle::build_inclusion_proof_nodes(&leaves, idx);
        // Idempotent: re-running an anchor must not duplicate proofs (unique on anchor_id, audit_seq).
        let _ = sqlx::query(
            "INSERT INTO merkle_proofs (anchor_id, audit_seq, proof_json) VALUES ($1, $2, $3) ON CONFLICT (anchor_id, audit_seq) DO NOTHING",
        )
        .bind(anchor_id)
        .bind(seq)
        .bind(serde_json::to_value(&proof).unwrap_or_else(|_| serde_json::json!([])))
        .execute(&state.db)
        .await;
    }

    info!("Anchored audit range {start_seq}..={end_seq} under Merkle root {root_hash}");

    // Category A: external trust anchors (TSA / cross-sign / optional BTC pending).
    if let Err(e) = publish::enqueue_external_publish(state, anchor_id, &anchor_ref, &root_hash).await {
        error!("External anchor publish enqueue failed for {anchor_id}: {e}");
    }

    Ok(Some(root_hash))
}
```[cite: 7]
