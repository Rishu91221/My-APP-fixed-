use serde_json::json;
use tracing::warn;

use crate::artifact::s3;
use crate::audit;
use crate::error::AppResult;
use crate::state::AppState;

/// Destroys stored material. The order is chosen so that a failure can always be retried:
///
/// 1. Delete every loot object from object storage. Deleting an absent object succeeds, so reruns are safe,
///    and the keys still come from the loot rows that have not been removed yet.
/// 2. In one transaction: delete loot rows, DEK history, ratchet state and pending tasks, revoke devices,
///    and set `triggered`. Either all of it lands or none of it does.
///
/// If step 1 fails, nothing is committed and `triggered` stays FALSE, so the heartbeat monitor retries.
pub async fn execute_destruct_sequence(state: &AppState) -> AppResult<()> {
    let objects: Vec<(String, String)> = sqlx::query_as("SELECT bucket, object_key FROM loot")
        .fetch_all(&state.db)
        .await?;
    for (bucket, key) in &objects {
        s3::delete_object(&state.s3, bucket, key).await?;
    }

    let mut tx = state.db.begin().await?;
    sqlx::query("DELETE FROM loot").execute(&mut *tx).await?;
    sqlx::query("DELETE FROM dek_history").execute(&mut *tx).await?;
    sqlx::query("DELETE FROM ratchet_state").execute(&mut *tx).await?;
    sqlx::query("DELETE FROM tasks WHERE state IN ('queued', 'leased')").execute(&mut *tx).await?;
    sqlx::query("UPDATE devices SET status = 'revoked'").execute(&mut *tx).await?;
    sqlx::query("UPDATE deadman_state SET triggered = TRUE, updated_at = NOW() WHERE id = 1")
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;

    let _ = state
        .nats
        .publish("system.destruct", serde_json::to_vec(&json!({ "event": "destruct_triggered" }))?.into())
        .await;

    let _ = audit::record_event(
        &state.db,
        "system:deadman",
        "system.destruct",
        "system:all",
        json!({ "status": "triggered", "objects_deleted": objects.len() }),
    )
    .await;

    warn!("Deadman destruct sequence completed");
    Ok(())
}
