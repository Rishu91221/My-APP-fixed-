use sqlx::Row;
use std::sync::Arc;
use std::time::Duration;
use tokio::time;
use tracing::{error, warn};

use crate::deadman::destruct;
use crate::state::AppState;

pub async fn run_deadman_monitor(state: Arc<AppState>, interval: Duration, shutdown: tokio_util::sync::CancellationToken) {
    let mut ticker = time::interval(interval);
    loop {
        tokio::select! {
            _ = shutdown.cancelled() => break,
            _ = ticker.tick() => {}
        }
        if let Err(err) = check_deadman_deadline(&state).await {
            error!("Deadman monitor error: {err}");
        }
    }
}

pub async fn check_deadman_deadline(state: &AppState) -> Result<(), sqlx::Error> {
    let row = sqlx::query(
        r#"
        SELECT armed, triggered, heartbeat_interval_sec,
               EXTRACT(EPOCH FROM (NOW() - last_heartbeat_at))::BIGINT AS elapsed_sec
        FROM deadman_state
        WHERE id = 1
        "#,
    )
    .fetch_optional(&state.db)
    .await?;

    let Some(r) = row else {
        return Ok(());
    };

    let armed: bool = r.get("armed");
    let triggered: bool = r.get("triggered");
    let interval_sec: i64 = r.get("heartbeat_interval_sec");
    let elapsed_sec: i64 = r.get::<Option<i64>, _>("elapsed_sec").unwrap_or(0);

    if armed && !triggered && elapsed_sec > interval_sec {
        warn!("Deadman heartbeat elapsed ({elapsed_sec}s > {interval_sec}s); triggering destruct");
        // On failure `triggered` stays FALSE, so the next tick retries the whole sequence.
        if let Err(err) = destruct::execute_destruct_sequence(state).await {
            error!("Deadman destruct failed; will retry on the next tick: {err}");
        }
    }
    Ok(())
}
