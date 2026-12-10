use std::sync::Arc;
use std::time::Duration;
use tokio::time;
use tracing::{error, info};

use crate::device::registry;
use crate::error::AppResult;
use crate::state::AppState;
use uuid::Uuid;

pub async fn run_lease_sweeper(state: Arc<AppState>, interval: Duration, shutdown: tokio_util::sync::CancellationToken) {
    let mut ticker = time::interval(interval);
    loop {
        tokio::select! {
            _ = shutdown.cancelled() => break,
            _ = ticker.tick() => {}
        }
        if let Err(err) = sweep_wipe_timeouts(&state).await {
            error!("Wipe timeout sweeper error: {err}");
        }
        match sweep_expired_leases(&state).await {
            Ok(count) if count > 0 => {
                info!("Requeued {count} expired task leases");
            }
            Ok(_) => {}
            Err(err) => {
                error!("Task lease sweeper error: {err}");
            }
        }
    }
}

/// Revokes devices stuck in `pending_revoke` for over an hour after their wipe was queued.
pub async fn sweep_wipe_timeouts(state: &AppState) -> AppResult<u64> {
    let stale: Vec<Uuid> = sqlx::query_scalar(
        r#"
        SELECT d.id FROM devices d
        WHERE d.status = 'pending_revoke'
          AND (SELECT MAX(t.created_at) FROM tasks t WHERE t.device_id = d.id AND t.capability = 'wipe')
              < NOW() - INTERVAL '1 hour'
        "#,
    )
    .fetch_all(&state.db)
    .await?;
    for device_id in &stale {
        registry::revoke_device(&state.db, *device_id).await?;
    }
    Ok(stale.len() as u64)
}

pub async fn sweep_expired_leases(state: &AppState) -> Result<u64, sqlx::Error> {
    let res = sqlx::query(
        r#"
        UPDATE tasks
        SET state = 'queued', lease_owner = NULL, lease_expires_at = NULL, updated_at = NOW()
        WHERE state = 'leased' AND lease_expires_at IS NOT NULL AND lease_expires_at < NOW()
        "#,
    )
    .execute(&state.db)
    .await?;

    Ok(res.rows_affected())
}
