use sqlx::PgPool;
use uuid::Uuid;

use crate::crypto::dek;
use crate::crypto::ratchet::DoubleRatchet;
use crate::error::{ApiError, AppResult};

pub async fn save_ratchet_state(
    pool: &PgPool,
    master_key: &[u8; 32],
    device_id: Uuid,
    ratchet: &DoubleRatchet,
) -> AppResult<()> {
    let serialized = serde_json::to_vec(ratchet)
        .map_err(|e| ApiError::Internal(format!("ratchet serialize error: {e}")))?;
    let wrapped = dek::wrap_key(master_key, &serialized)?;

    sqlx::query(
        r#"
        INSERT INTO ratchet_state (device_id, state_enc, updated_at)
        VALUES ($1, $2, NOW())
        ON CONFLICT (device_id)
        DO UPDATE SET state_enc = EXCLUDED.state_enc, updated_at = NOW()
        "#,
    )
    .bind(device_id)
    .bind(&wrapped)
    .execute(pool)
    .await?;

    Ok(())
}

pub async fn load_ratchet_state(
    pool: &PgPool,
    master_key: &[u8; 32],
    device_id: Uuid,
) -> AppResult<Option<DoubleRatchet>> {
    let row: Option<(Vec<u8>,)> = sqlx::query_as(
        "SELECT state_enc FROM ratchet_state WHERE device_id = $1",
    )
    .bind(device_id)
    .fetch_optional(pool)
    .await?;

    let Some((wrapped,)) = row else {
        return Ok(None);
    };

    let plain = dek::unwrap_key(master_key, &wrapped)?;
    let ratchet: DoubleRatchet = serde_json::from_slice(&plain)
        .map_err(|e| ApiError::Internal(format!("ratchet deserialize error: {e}")))?;
    ratchet.ensure_schema()?;
    Ok(Some(ratchet))
}
