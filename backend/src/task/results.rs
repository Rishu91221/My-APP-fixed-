use serde_json::Value;
use sqlx::PgPool;
use uuid::Uuid;

use crate::device::registry;
use crate::error::AppResult;
use crate::task::lease;

/// Reads a stored result for an operator response. Encrypted rows are unwrapped. Rows written before
/// migration 014 fall back to the legacy plaintext column. A row that cannot be unwrapped is reported, not hidden.
pub fn stored_result(master_key: &[u8; 32], enc: Option<Vec<u8>>, legacy: Option<Value>) -> Option<Value> {
    match enc {
        Some(wrapped) => Some(
            crate::crypto::dek::unwrap_key(master_key, &wrapped)
                .ok()
                .and_then(|plain| serde_json::from_slice::<Value>(&plain).ok())
                .unwrap_or_else(|| serde_json::json!({ "error": "result_unreadable" })),
        ),
        None => legacy,
    }
}

/// Applies one device-reported result. Shared by the poll queue and the telemetry endpoint, so both paths
/// finish a task the same way. Returns true only when this call completed the task.
///
/// - A result without a parseable task_id (the legacy shape) is ignored.
/// - A result for a task that is not leased to this device, or is already finished, changes nothing (idempotent).
pub async fn apply_device_result(
    pool: &PgPool,
    master_key: &[u8; 32],
    device_id: Uuid,
    result: &Value,
) -> AppResult<bool> {
    let Some(task_id) = result
        .get("task_id")
        .and_then(|v| v.as_str())
        .and_then(|s| Uuid::parse_str(s).ok())
    else {
        return Ok(false);
    };

    let succeeded = result.get("ok").and_then(|v| v.as_bool()) == Some(true);
    let next_state = if succeeded { "completed" } else { "failed" };

    // Results are stored wrapped under the master key, the same as ratchet state. The plaintext column is cleared.
    let serialized = serde_json::to_vec(result)
        .map_err(|e| crate::error::ApiError::Internal(format!("result serialize error: {e}")))?;
    let wrapped = crate::crypto::dek::wrap_key(master_key, &serialized)?;

    let updated = sqlx::query(
        "UPDATE tasks SET state = $4, result_json = NULL, result_enc = $1, updated_at = NOW() WHERE id = $2 AND device_id = $3 AND state IN ('leased', 'queued', 'running')",
    )
    .bind(wrapped)
    .bind(task_id)
    .bind(device_id)
    .bind(next_state)
    .execute(pool)
    .await?
    .rows_affected();
    if updated == 0 {
        return Ok(false);
    }

    lease::release_for_task(pool, task_id).await?;

    if succeeded {
        let wipe_acked = sqlx::query(
            "SELECT 1 FROM devices d WHERE d.id = $1 AND d.status = 'pending_revoke' AND EXISTS (SELECT 1 FROM tasks t WHERE t.id = $2 AND t.device_id = $1 AND t.capability = 'wipe' AND t.state = 'completed')",
        )
        .bind(device_id)
        .bind(task_id)
        .fetch_optional(pool)
        .await?;
        if wipe_acked.is_some() {
            registry::revoke_device(pool, device_id).await?;
        }
    }
    Ok(true)
}
