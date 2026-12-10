//! Category D-11: enforce retain_until / soft-erase for loot and task results.
//! Audit log rows are never deleted (D-12).
//! Pending (unreviewed) captures are purged after `pending_hours`.
//! Kept loot past `loot_days` is soft-erased AND its S3 objects are deleted.

use std::sync::Arc;
use std::time::Duration;
use tracing::{error, info, warn};

use crate::artifact::s3;
use crate::error::AppResult;
use crate::state::AppState;

const RETENTION_BATCH_LIMIT: i64 = 100;

pub async fn run_retention_worker(
    state: Arc<AppState>,
    interval: Duration,
    shutdown: tokio_util::sync::CancellationToken,
) {
    let mut ticker = tokio::time::interval(interval);
    ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);

    loop {
        tokio::select! {
            _ = shutdown.cancelled() => break,
            _ = ticker.tick() => {}
        }
        if let Err(e) = apply_retention(&state).await {
            error!("retention worker: {e}");
        }
    }
}

async fn delete_loot_objects(state: &AppState, bucket: &str, object_key: &str) {
    if let Some(base) = object_key.strip_suffix("/manifest") {
        match s3::get_decrypted_artifact(
            &state.s3, bucket, object_key, &state.config.master_key,
        ).await {
            Ok(bytes) => {
                if let Ok(manifest) = serde_json::from_slice::<serde_json::Value>(&bytes) {
                    if let Some(total) = manifest.get("total_chunks").and_then(|v| v.as_u64()) {
                        for idx in 0..total {
                            let chunk_key = format!("{}/{}_of_{}", base, idx, total);
                            if let Err(e) = s3::delete_object(&state.s3, bucket, &chunk_key).await {
                                warn!(key = %chunk_key, "retention: chunk delete failed: {e}");
                            }
                        }
                    }
                    if let Some(assembled) = manifest.get("assembled_key").and_then(|v| v.as_str()) {
                        if let Err(e) = s3::delete_object(&state.s3, bucket, assembled).await {
                            warn!(key = %assembled, "retention: assembled delete failed: {e}");
                        }
                    }
                }
            }
            Err(e) => warn!(key = %object_key, "retention: manifest read failed: {e}"),
        }
        if let Err(e) = s3::delete_object(&state.s3, bucket, object_key).await {
            warn!(key = %object_key, "retention: manifest delete failed: {e}");
        }
    } else {
        if let Err(e) = s3::delete_object(&state.s3, bucket, object_key).await {
            warn!(key = %object_key, "retention: object delete failed: {e}");
        }
    }
}

async fn apply_retention(state: &AppState) -> AppResult<()> {
    let policy = sqlx::query_as::<_, (i32, i32, i32, i32)>(
        "SELECT loot_days, task_result_days, audit_days, pending_hours \
         FROM data_retention_policy WHERE id = 1",
    )
    .fetch_optional(&state.db)
    .await
    .unwrap_or(None);

    let (loot_days, task_days, _audit_days, pending_hours) =
        policy.unwrap_or((90, 30, 3650, 24));

    // 1) Purge unreviewed pending captures: delete objects, then rows.
    let pending: Vec<(uuid::Uuid, String, String)> = sqlx::query_as(
        r#"SELECT id, bucket, object_key FROM loot
           WHERE review_state = 'pending'
             AND created_at < NOW() - make_interval(hours => $1)
           LIMIT $2"#,
    )
    .bind(pending_hours)
    .bind(RETENTION_BATCH_LIMIT)
    .fetch_all(&state.db)
    .await?;
    let mut pending_deleted = 0u64;
    for (id, bucket, object_key) in pending.iter() {
        delete_loot_objects(state, bucket, object_key).await;
        if let Err(e) = sqlx::query("DELETE FROM loot WHERE id = $1 AND review_state = 'pending'")
            .bind(id)
            .execute(&state.db)
            .await
        {
            warn!(loot_id = %id, "retention: pending row delete failed: {e}");
            continue;
        }
        pending_deleted += 1;
    }

    // 2) Soft-erase kept loot past policy; delete S3 bytes for each.
    let erased_rows: Vec<(String, String)> = sqlx::query_as(
        r#"WITH due AS (
             SELECT id FROM loot
             WHERE erased_at IS NULL
               AND review_state = 'kept'
               AND created_at < NOW() - make_interval(days => $1)
             LIMIT $2
           )
           UPDATE loot
           SET erased_at = NOW()
           WHERE id IN (SELECT id FROM due)
           RETURNING bucket, object_key"#,
    )
    .bind(loot_days)
    .bind(RETENTION_BATCH_LIMIT)
    .fetch_all(&state.db)
    .await?;
    let loot_n = erased_rows.len() as u64;
    let mut objects_deleted = 0u64;
    for (bucket, object_key) in erased_rows.iter() {
        delete_loot_objects(state, bucket, object_key).await;
        objects_deleted += 1;
    }

    // 3) Clear large task results past retention; keep the row for FKs.
    let task_n = sqlx::query(
        r#"UPDATE tasks
           SET result_json = NULL,
               updated_at = NOW()
           WHERE result_json IS NOT NULL
             AND COALESCE(retain_until, created_at + make_interval(days => $1)) < NOW()
             AND state IN ('completed', 'failed', 'cancelled')"#,
    )
    .bind(task_days)
    .execute(&state.db)
    .await?
    .rows_affected();

    if pending_deleted + loot_n + task_n > 0 {
        info!(pending_deleted, loot_n, task_n, objects_deleted, "retention applied");
        metrics::counter!("platform_retention_pending_purged_total").increment(pending_deleted);
        metrics::counter!("platform_retention_loot_erased_total").increment(loot_n);
        metrics::counter!("platform_retention_loot_objects_deleted_total").increment(objects_deleted);
        metrics::counter!("platform_retention_task_results_cleared_total").increment(task_n);
    }
    Ok(())
}
