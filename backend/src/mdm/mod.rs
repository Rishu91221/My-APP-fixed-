pub mod incidents;
pub mod policy;

use crate::audit;
use crate::error::AppResult;
use serde_json::{json, Value};
use sqlx::PgPool;
use uuid::Uuid;

/// Privileged operation envelope written into the hash-chained audit log.
pub async fn record_privileged(
    pool: &PgPool,
    actor: &str,
    role: &str,
    action: &str,
    resource: &str,
    correlation_id: &str,
    target_device: Option<&str>,
    outcome: &str,
    details: Value,
) -> AppResult<i64> {
    let mut enriched = details;
    if let Some(obj) = enriched.as_object_mut() {
        obj.insert("role".into(), json!(role));
        obj.insert("correlation_id".into(), json!(correlation_id));
        obj.insert("outcome".into(), json!(outcome));
        if let Some(d) = target_device {
            obj.insert("target_device".into(), json!(d));
        }
        obj.insert("accountability".into(), json!("privileged"));
    }
    audit::record_event(pool, actor, action, resource, enriched).await
}

pub fn new_correlation_id() -> String {
    Uuid::new_v4().to_string()
}
