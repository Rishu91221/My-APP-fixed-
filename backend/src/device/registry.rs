use rand::{rngs::OsRng, RngCore};
use serde::Serialize;
use sqlx::{PgPool, Row};
use uuid::Uuid;

use crate::crypto::dek;
use crate::error::AppResult;

#[derive(Serialize)]
pub struct EnrolledDevice {
    pub id: Uuid,
    pub label: String,
    pub platform: String,
    pub status: String,
    pub hmac_key_hex: String,
    pub x3dh_psk_hex: String,
    pub operator_pub_hex: String,
    pub server_url: String,
}

#[derive(Serialize)]
pub struct DeviceSummary {
    pub id: Uuid,
    pub label: String,
    pub platform: String,
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_seen_at: Option<String>,
}

pub async fn enroll_device(
    pool: &PgPool,
    master_key: &[u8; 32],
    label: &str,
    platform: &str,
    operator_pub_hex: &str,
    server_url: &str,
) -> AppResult<EnrolledDevice> {
    let id = Uuid::new_v4();
    let mut raw_hmac_key = [0u8; 32];
    OsRng.fill_bytes(&mut raw_hmac_key);
    let wrapped_key = dek::wrap_key(master_key, &raw_hmac_key)?;
    let mut raw_psk = [0u8; 32];
    OsRng.fill_bytes(&mut raw_psk);
    let wrapped_psk = dek::wrap_key(master_key, &raw_psk)?;

    sqlx::query(
        "INSERT INTO devices (id, label, platform, status, hmac_key_enc, x3dh_psk_enc, operator_pub_hex) VALUES ($1, $2, $3, 'pending', $4, $5, $6)",
    )
    .bind(id)
    .bind(label)
    .bind(platform)
    .bind(&wrapped_key)
    .bind(&wrapped_psk)
    .bind(operator_pub_hex)
    .execute(pool)
    .await?;

    Ok(EnrolledDevice {
        id,
        label: label.to_string(),
        platform: platform.to_string(),
        status: "pending".to_string(),
        hmac_key_hex: hex::encode(raw_hmac_key),
        x3dh_psk_hex: hex::encode(raw_psk),
        operator_pub_hex: operator_pub_hex.to_string(),
        server_url: server_url.to_string(),
    })
}

pub async fn get_device(pool: &PgPool, device_id: Uuid) -> AppResult<Option<DeviceSummary>> {
    let row = sqlx::query("SELECT id, label, platform, status, last_seen_at::text AS last_seen_at FROM devices WHERE id = $1")
        .bind(device_id)
        .fetch_optional(pool)
        .await?;
    Ok(row.map(|r| DeviceSummary {
        id: r.get("id"),
        label: r.get("label"),
        platform: r.get("platform"),
        status: r.get("status"),
        last_seen_at: r.try_get("last_seen_at").ok(),
    }))
}

pub async fn list_devices(pool: &PgPool) -> AppResult<Vec<DeviceSummary>> {
    let rows = sqlx::query("SELECT id, label, platform, status, last_seen_at::text AS last_seen_at FROM devices WHERE erased_at IS NULL ORDER BY created_at DESC")
        .fetch_all(pool)
        .await?;

    Ok(rows
        .into_iter()
        .map(|r| DeviceSummary {
            id: r.get("id"),
            label: r.get("label"),
            platform: r.get("platform"),
            status: r.get("status"),
            last_seen_at: r.try_get("last_seen_at").ok(),
        })
        .collect())
}

pub async fn mark_pending_revoke(pool: &PgPool, device_id: Uuid) -> AppResult<()> {
    sqlx::query("UPDATE devices SET status = 'pending_revoke' WHERE id = $1 AND status <> 'revoked'")
        .bind(device_id)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn revoke_device(pool: &PgPool, device_id: Uuid) -> AppResult<()> {
    sqlx::query("UPDATE devices SET status = 'revoked' WHERE id = $1")
        .bind(device_id)
        .execute(pool)
        .await?;
    sqlx::query("DELETE FROM ratchet_state WHERE device_id = $1")
        .bind(device_id)
        .execute(pool)
        .await?;
    Ok(())
}
