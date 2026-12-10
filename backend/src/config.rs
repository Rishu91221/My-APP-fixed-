use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use serde::Deserialize;
use std::env;

use crate::error::{ApiError, AppResult};
use crate::secrets;

#[derive(Clone, Deserialize)]
pub struct AppConfig {
    pub app_env: String,
    pub bind_addr: String,
    pub database_url: String,
    pub redis_url: String,
    pub nats_url: String,
    pub s3_endpoint: String,
    pub s3_region: String,
    pub s3_bucket: String,
    pub s3_access_key: String,
    pub s3_secret_key: String,
    pub master_key: [u8; 32],
    pub jwt_signing_key: [u8; 32],
    pub x3dh_psk: [u8; 32],
    pub device_hmac_pepper: [u8; 32],
    pub jwt_ttl_sec: u64,
    pub task_lease_sec: u64,
    pub audit_anchor_interval_sec: u64,
    pub deadman_heartbeat_sec: u64,
    pub max_clock_skew_sec: i64,
    pub cors_allowed_origins: Vec<String>,
    /// RFC 3161 TSA URL (e.g. https://freetsa.org/tsr). Empty disables TSA publishing.
    pub tsa_url: String,
    /// Optional second host that accepts POST { anchor_id, anchor_ref, root_hash }.
    pub audit_cross_sign_url: String,
    /// When true, record a pending bitcoin_op_return row (requires external wallet worker for A-1).
    pub audit_bitcoin_publish_enabled: bool,
}

impl AppConfig {
    pub fn from_env() -> AppResult<Self> {
        let master_key = decode_32_byte_b64("MASTER_KEY_B64")?;
        let jwt_signing_key = decode_32_byte_b64("JWT_SIGNING_KEY_B64")?;
        let x3dh_psk = decode_32_byte_b64("X3DH_PSK_B64")?;
        let device_hmac_pepper = decode_32_byte_b64("DEVICE_HMAC_PEPPER_B64")?;

        Ok(Self {
            app_env: env::var("APP_ENV").unwrap_or_else(|_| "production".to_string()),
            bind_addr: env::var("BIND_ADDR").unwrap_or_else(|_| "0.0.0.0:8080".to_string()),
            database_url: secrets::load_secret("DATABASE_URL")
                .or_else(|_| env::var("DATABASE_URL").map_err(|_| ApiError::Config("DATABASE_URL is required".into())))?,
            redis_url: env::var("REDIS_URL")
                .unwrap_or_else(|_| "redis://127.0.0.1:6379/".to_string()),
            nats_url: env::var("NATS_URL")
                .unwrap_or_else(|_| "nats://127.0.0.1:4222".to_string()),
            s3_endpoint: env::var("S3_ENDPOINT")
                .unwrap_or_else(|_| "http://127.0.0.1:9000".to_string()),
            s3_region: env::var("S3_REGION").unwrap_or_else(|_| "us-east-1".to_string()),
            s3_bucket: env::var("S3_BUCKET").unwrap_or_else(|_| "platform-loot".to_string()),
            s3_access_key: env::var("S3_ACCESS_KEY").unwrap_or_else(|_| "minioadmin".to_string()),
            s3_secret_key: env::var("S3_SECRET_KEY").unwrap_or_else(|_| "minioadmin".to_string()),
            master_key,
            jwt_signing_key,
            x3dh_psk,
            device_hmac_pepper,
            jwt_ttl_sec: parse_u64("JWT_TTL_SECONDS", 28_800),
            task_lease_sec: parse_u64("TASK_LEASE_SECONDS", 60),
            audit_anchor_interval_sec: parse_u64("AUDIT_ANCHOR_INTERVAL_SECONDS", 60),
            deadman_heartbeat_sec: parse_u64("DEADMAN_HEARTBEAT_SECONDS", 43_200),
        // Comma-separated list. Empty means no cross-origin access at all (fail closed).
        cors_allowed_origins: std::env::var("ALLOWED_ORIGINS")
            .or_else(|_| std::env::var("CORS_ALLOWED_ORIGINS"))
            .unwrap_or_default()
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .collect(),
            max_clock_skew_sec: env::var("MAX_CLOCK_SKEW_SECONDS")
                .ok()
                .and_then(|v| v.parse::<i64>().ok())
                .unwrap_or(60),
            tsa_url: env::var("AUDIT_TSA_URL").unwrap_or_else(|_| "https://freetsa.org/tsr".to_string()),
            audit_cross_sign_url: env::var("AUDIT_CROSS_SIGN_URL").unwrap_or_default(),
            audit_bitcoin_publish_enabled: env::var("AUDIT_BITCOIN_PUBLISH")
                .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
                .unwrap_or(false),
        })
    }
}

fn decode_32_byte_b64(key_name: &str) -> AppResult<[u8; 32]> {
    let raw = secrets::load_secret(key_name)?;
    let bytes = B64
        .decode(raw.trim())
        .map_err(|e| ApiError::Config(format!("Invalid base64 in {key_name}: {e}")))?;
    if bytes.len() != 32 {
        return Err(ApiError::Config(format!(
            "{key_name} must decode to exactly 32 bytes, got {}",
            bytes.len()
        )));
    }
    let mut out = [0u8; 32];
    out.copy_from_slice(&bytes);
    Ok(out)
}

fn parse_u64(name: &str, default: u64) -> u64 {
    env::var(name)
        .ok()
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(default)
}
