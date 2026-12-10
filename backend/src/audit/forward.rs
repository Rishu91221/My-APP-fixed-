//! C-7: optional forward of audit events to a write-once sink.
use serde_json::Value;
use tracing::warn;
use crate::state::AppState;

pub async fn maybe_forward(state: &AppState, seq: i64, entry_hash: &str, action: &str, details: &Value) {
    let Ok(url) = std::env::var("AUDIT_FORWARD_URL") else { return };
    if url.trim().is_empty() { return; }
    let Ok(client) = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(5))
        .build() else { return };
    let body = serde_json::json!({
        "seq": seq,
        "entry_hash": entry_hash,
        "action": action,
        "details": details,
    });
    if let Err(e) = client.post(&url).json(&body).send().await {
        warn!(seq, "audit forward failed: {e}");
        metrics::counter!("platform_audit_forward_failures_total").increment(1);
    }
    let _ = state;
}
