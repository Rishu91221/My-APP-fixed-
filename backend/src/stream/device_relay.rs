use dashmap::DashMap;
use tokio::sync::mpsc;
use uuid::Uuid;

use crate::device::session as dev_session;
use crate::error::{ApiError, AppResult};
use crate::state::AppState;
use crate::task::composer;

/// Live outbound channel per connected device, so operator commands can reach the right socket.
#[derive(Default)]
pub struct DeviceRegistry {
    senders: DashMap<Uuid, mpsc::Sender<String>>,
}

impl DeviceRegistry {
    pub fn new() -> Self {
        Self::default()
    }

    /// Registers the device's sender, replacing any previous connection for the same device.
    pub fn register(&self, device_id: Uuid, tx: mpsc::Sender<String>) {
        self.senders.insert(device_id, tx);
    }

    /// Removes the entry only if it still belongs to this connection, so a reconnect is not clobbered.
    pub fn unregister(&self, device_id: Uuid, tx: &mpsc::Sender<String>) {
        self.senders.remove_if(&device_id, |_, current| current.same_channel(tx));
    }

    pub fn sender(&self, device_id: Uuid) -> Option<mpsc::Sender<String>> {
        self.senders.get(&device_id).map(|entry| entry.value().clone())
    }

    pub fn connected_count(&self) -> usize {
        self.senders.len()
    }
}

/// Encrypts a command envelope with the device's ratchet and queues it on the device's live socket.
///
/// Returns `Ok(false)` when the device is not connected (the device picks the task up on its next poll).
/// Returns `Err` when there is no ratchet session, so nothing is ever sent in plaintext.
pub async fn push_task(
    state: &AppState,
    device_id: Uuid,
    task_id: Uuid,
    capability: &str,
    priority: i32,
    payload: serde_json::Value,
) -> AppResult<bool> {
    let Some(tx) = state.device_registry.sender(device_id) else {
        return Ok(false);
    };

    let lock = dev_session::ratchet_lock(device_id);
    let _ratchet_guard = lock.lock().await;
    let mut ratchet = dev_session::get_or_load_ratchet(state, device_id).await?;
    let envelope = composer::build_command_envelope(task_id, capability, priority, payload);
    let env_bytes = serde_json::to_vec(&envelope)
        .map_err(|e| ApiError::Internal(format!("envelope serialize error: {e}")))?;
    let msg = ratchet.encrypt(&env_bytes, device_id.as_bytes())?;
    dev_session::save_ratchet_cached(state, device_id, &ratchet).await?;

    let frame = serde_json::json!({ "envelope": msg }).to_string();
    tx.try_send(frame).map_err(|e| match e {
        mpsc::error::TrySendError::Full(_) => ApiError::Internal("device outbound queue full".into()),
        mpsc::error::TrySendError::Closed(_) => ApiError::Internal("device socket closed".into()),
    })?;

    // Live delivery must move the task out of `queued` so apply_device_result can complete it.
    // Poll path already leases via lease_queued_tasks; without this, WS-delivered results are ignored.
    let lease_owner = format!("live-push:{}", Uuid::new_v4());
    let expires_at = chrono::Utc::now() + chrono::Duration::seconds(state.config.task_lease_sec as i64);
    let _ = sqlx::query(
        r#"
        UPDATE tasks
        SET state = 'leased',
            lease_owner = $2,
            lease_expires_at = $3,
            updated_at = NOW()
        WHERE id = $1 AND state = 'queued'
        "#,
    )
    .bind(task_id)
    .bind(&lease_owner)
    .bind(expires_at)
    .execute(&state.db)
    .await?;

    Ok(true)
}
