use chrono::Utc;
use serde::Serialize;
use serde_json::Value;
use uuid::Uuid;

#[derive(Serialize)]
pub struct CommandEnvelope {
    pub envelope_id: Uuid,
    pub task_id: Uuid,
    pub capability: String,
    pub priority: i32,
    pub issued_at: i64,
    pub payload: Value,
}

pub fn build_command_envelope(
    task_id: Uuid,
    capability: &str,
    priority: i32,
    payload: Value,
) -> CommandEnvelope {
    CommandEnvelope {
        envelope_id: Uuid::new_v4(),
        task_id,
        capability: capability.to_string(),
        priority,
        issued_at: Utc::now().timestamp(),
        payload,
    }
}
