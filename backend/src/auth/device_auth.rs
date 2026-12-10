use axum::http::HeaderMap;
use chrono::Utc;
use sqlx::Row;
use subtle::ConstantTimeEq;
use uuid::Uuid;

use crate::crypto::{dek, hmac_auth};
use crate::error::{ApiError, AppResult};
use crate::state::AppState;

pub struct VerifiedDevice {
    pub device_id: Uuid,
}

pub async fn verify_device_request(
    state: &AppState,
    headers: &HeaderMap,
    method: &str,
    path: &str,
    body_bytes: &[u8],
) -> AppResult<VerifiedDevice> {
    let dev_id_str = headers
        .get("X-Device-Id")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| ApiError::Unauthorized("missing X-Device-Id".into()))?;
    let ts_str = headers
        .get("X-Auth-Ts")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| ApiError::Unauthorized("missing X-Auth-Ts".into()))?;
    let nonce = headers
        .get("X-Auth-Nonce")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| ApiError::Unauthorized("missing X-Auth-Nonce".into()))?;
    let sig_hex = headers
        .get("X-Auth-Sig")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| ApiError::Unauthorized("missing X-Auth-Sig".into()))?;

    let device_id: Uuid = dev_id_str
        .parse()
        .map_err(|_| ApiError::Unauthorized("invalid X-Device-Id uuid".into()))?;

    // Optional edge mTLS: when REQUIRE_DEVICE_MTLS=1 (or MTLS_REQUIRED=1), the proxy must
    // forward the verified client cert identity and it must match this device id.
    let mtls_required = std::env::var("REQUIRE_DEVICE_MTLS")
        .or_else(|_| std::env::var("MTLS_REQUIRED"))
        .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
        .unwrap_or(false);
    if mtls_required {
        let cn = headers
            .get("X-Client-Cert-CN")
            .or_else(|| headers.get("X-SSL-Client-S-DN-CN"))
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        if cn.is_empty() {
            return Err(ApiError::Unauthorized(
                "mTLS required: missing client certificate identity".into(),
            ));
        }
        // Accept CN equal to device UUID or ending with /{device_id}
        let cn_ok = cn == dev_id_str || cn.ends_with(&format!("/{dev_id_str}"));
        if !cn_ok {
            return Err(ApiError::Forbidden(
                "mTLS client identity does not match X-Device-Id".into(),
            ));
        }
    }

    let req_ts: i64 = ts_str
        .parse()
        .map_err(|_| ApiError::Unauthorized("invalid X-Auth-Ts timestamp".into()))?;
    let now_ts = Utc::now().timestamp();
    if (now_ts - req_ts).abs() > state.config.max_clock_skew_sec {
        return Err(ApiError::Unauthorized("request timestamp outside allowed skew".into()));
    }

    let row = sqlx::query("SELECT status, hmac_key_enc FROM devices WHERE id = $1")
        .bind(device_id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| ApiError::Unauthorized("unknown device".into()))?;

    let status: String = row.get("status");
    if status == "revoked" {
        return Err(ApiError::Forbidden("device has been revoked".into()));
    }

    let enc_key: Vec<u8> = row.get("hmac_key_enc");
    let raw_key = dek::unwrap_key(&state.config.master_key, &enc_key)?;

    let expected_sig = hmac_auth::compute_canonical_hmac(
        &raw_key,
        method,
        path,
        ts_str,
        nonce,
        body_bytes,
    );

    let provided_bytes = sig_hex.as_bytes();
    let expected_bytes = expected_sig.as_bytes();
    if provided_bytes.len() != expected_bytes.len()
        || provided_bytes.ct_eq(expected_bytes).unwrap_u8() != 1
    {
        return Err(ApiError::Unauthorized("invalid hmac signature".into()));
    }

    // Record the nonce only after the signature is valid, so unauthenticated requests cannot fill the store.
    let mut redis_conn = state.redis.clone();
    let nonce_key = format!("nonce:{device_id}:{nonce}");
    let inserted: Option<String> = redis::cmd("SET")
        .arg(&nonce_key)
        .arg("1")
        .arg("NX")
        .arg("EX")
        .arg(state.config.max_clock_skew_sec * 2 + 1)
        .query_async(&mut redis_conn)
        .await?;
    if inserted.is_none() {
        return Err(ApiError::Unauthorized("replay nonce detected".into()));
    }

    let _ = sqlx::query("UPDATE devices SET last_seen_at = NOW(), status = 'online' WHERE id = $1")
        .bind(device_id)
        .execute(&state.db)
        .await;

    Ok(VerifiedDevice { device_id })
}