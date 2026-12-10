use chrono::Utc;
use serde_json::Value;
use sqlx::{PgPool, Row};
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::Mutex;
use uuid::Uuid;

use crate::error::AppResult;

#[derive(Debug, Clone)]
pub struct LeasedTask {
    pub id: Uuid,
    pub device_id: Uuid,
    pub capability: String,
    pub priority: i32,
    pub payload_json: Value,
}

#[derive(Clone)]
pub struct LeaseManager {
    active_leases: Arc<Mutex<HashMap<Uuid, i64>>>,
}

impl LeaseManager {
    pub fn new() -> Self {
        Self {
            active_leases: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub async fn track_lease(&self, task_id: Uuid, expires_at_ts: i64) {
        let mut guard = self.active_leases.lock().await;
        guard.insert(task_id, expires_at_ts);
    }

    pub async fn release_lease(&self, task_id: Uuid) {
        let mut guard = self.active_leases.lock().await;
        guard.remove(&task_id);
    }
}

/// Clears the lease on a task once its result has been applied, so the expiry sweep never touches it again.
pub async fn release_for_task(pool: &PgPool, task_id: Uuid) -> AppResult<()> {
    sqlx::query("UPDATE tasks SET lease_expires_at = NULL WHERE id = $1")
        .bind(task_id)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn lease_queued_tasks(
    pool: &PgPool,
    device_id: Uuid,
    max_commands: i64,
    lease_seconds: i64,
) -> AppResult<Vec<LeasedTask>> {
    let mut tx = pool.begin().await?;
    let lease_owner = format!("gateway:{}", Uuid::new_v4());
    let expires_at = Utc::now() + chrono::Duration::seconds(lease_seconds.max(10));

    let rows = sqlx::query(
        r#"
        WITH candidate AS (
            SELECT id
            FROM tasks
            WHERE device_id = $1 AND state = 'queued'
            ORDER BY priority DESC, created_at ASC
            LIMIT $2
            FOR UPDATE SKIP LOCKED
        )
        UPDATE tasks t
        SET state = 'leased',
            lease_owner = $3,
            lease_expires_at = $4,
            updated_at = NOW()
        FROM candidate c
        WHERE t.id = c.id
        RETURNING t.id, t.device_id, t.capability, t.priority, t.payload_json
        "#,
    )
    .bind(device_id)
    .bind(max_commands)
    .bind(&lease_owner)
    .bind(expires_at)
    .fetch_all(&mut *tx)
    .await?;

    tx.commit().await?;

    let mut leased = Vec::with_capacity(rows.len());
    for r in rows {
        leased.push(LeasedTask {
            id: r.get("id"),
            device_id: r.get("device_id"),
            capability: r.get("capability"),
            priority: r.get("priority"),
            payload_json: r.get("payload_json"),
        });
    }
    Ok(leased)
}
