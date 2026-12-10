use dashmap::DashMap;
use redis::AsyncCommands;
use std::sync::{Arc, OnceLock};
use tokio::sync::Mutex;
use uuid::Uuid;

use crate::crypto::ratchet::DoubleRatchet;
use crate::crypto::ratchet_state;
use crate::error::{ApiError, AppResult};
use crate::state::AppState;

/// One async lock per device. Every path that loads, advances and saves a device's ratchet holds it, so two
/// concurrent writers cannot both encrypt with the same chain key (key and nonce reuse).
/// Scope is this process; a multi-instance deployment needs a shared lock before it scales out.
static RATCHET_LOCKS: OnceLock<DashMap<Uuid, Arc<Mutex<()>>>> = OnceLock::new();

pub fn ratchet_lock(device_id: Uuid) -> Arc<Mutex<()>> {
    let map = RATCHET_LOCKS.get_or_init(DashMap::new);
    let entry = map.entry(device_id).or_insert_with(|| Arc::new(Mutex::new(())));
    entry.value().clone()
}

pub async fn get_or_load_ratchet(state: &AppState, device_id: Uuid) -> AppResult<DoubleRatchet> {
    let mut redis_conn = state.redis.clone();
    let cache_key = format!("ratchet:{device_id}");
    let cached: Option<String> = redis_conn.get(&cache_key).await?;

    if let Some(json_str) = cached {
        if let Ok(r) = serde_json::from_str::<DoubleRatchet>(&json_str) {
            if r.ensure_schema().is_ok() {
                return Ok(r);
            }
        }
    }

    if let Some(db_ratchet) =
        ratchet_state::load_ratchet_state(&state.db, &state.config.master_key, device_id).await?
    {
        let serialized = serde_json::to_string(&db_ratchet)
            .map_err(|e| ApiError::Internal(format!("ratchet cache serialize error: {e}")))?;
        let _: () = redis_conn.set_ex(&cache_key, serialized, 900).await?;
        return Ok(db_ratchet);
    }

    Err(ApiError::Unauthorized(
        "no active ratchet session for device; perform /handshake first".into(),
    ))
}

pub async fn save_ratchet_cached(
    state: &AppState,
    device_id: Uuid,
    ratchet: &DoubleRatchet,
) -> AppResult<()> {
    ratchet_state::save_ratchet_state(&state.db, &state.config.master_key, device_id, ratchet).await?;

    let mut redis_conn = state.redis.clone();
    let cache_key = format!("ratchet:{device_id}");
    let serialized = serde_json::to_string(ratchet)
        .map_err(|e| ApiError::Internal(format!("ratchet cache serialize error: {e}")))?;
    let _: () = redis_conn.set_ex(&cache_key, serialized, 900).await?;
    Ok(())
}
