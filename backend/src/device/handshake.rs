use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::Row;
use uuid::Uuid;

use crate::audit;
use crate::auth::x3dh;
use crate::crypto::ratchet::DoubleRatchet;
use crate::device::session as dev_session;
use crate::error::{ApiError, AppResult};
use crate::state::AppState;

#[derive(Deserialize)]
pub struct HandshakeRequest {
    #[serde(alias = "ephemeral_pub")]
    pub client_pub: String,
    #[serde(default)]
    pub nonce: Option<String>,
}

#[derive(Serialize)]
pub struct HandshakeResponse {
    #[serde(rename = "server_ephemeral_pub")]
    pub server_pub: String,
    pub salt: String,
}

pub async fn process_device_handshake(
    state: &AppState,
    device_id: Uuid,
    req: HandshakeRequest,
) -> AppResult<HandshakeResponse> {
    let client_pub_raw = B64
        .decode(req.client_pub.trim())
        .map_err(|e| ApiError::BadRequest(format!("invalid client_pub base64: {e}")))?;
    if client_pub_raw.len() != 32 {
        return Err(ApiError::BadRequest("client_pub must be 32 bytes".into()));
    }
    let mut client_pub = [0u8; 32];
    client_pub.copy_from_slice(&client_pub_raw);

    let row = sqlx::query("SELECT x3dh_psk_enc FROM devices WHERE id = $1")
        .bind(device_id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| ApiError::Unauthorized("unknown device".into()))?;
    let psk_enc: Option<Vec<u8>> = row.get("x3dh_psk_enc");
    let psk_enc = psk_enc
        .ok_or_else(|| ApiError::Forbidden("device has no provisioned psk; re-enroll it".into()))?;
    let psk_raw = crate::crypto::dek::unwrap_key(&state.config.master_key, &psk_enc)?;
    let psk: [u8; 32] = psk_raw
        .as_slice()
        .try_into()
        .map_err(|_| ApiError::Internal("stored psk has wrong length".into()))?;

    let (server_priv, server_pub) = x3dh::generate_x25519_keypair();
    let dh_secret = x3dh::compute_dh_shared(&server_priv, &client_pub);
    // Salt is SHA-256(client nonce) when the client supplies one, otherwise random; it is returned to the client.
    let salt: Vec<u8> = match req.nonce.as_deref() {
        Some(n) => {
            let nonce_raw = B64
                .decode(n.trim())
                .map_err(|e| ApiError::BadRequest(format!("invalid nonce base64: {e}")))?;
            if nonce_raw.len() < 16 || nonce_raw.len() > 64 {
                return Err(ApiError::BadRequest("nonce must be 16 to 64 bytes".into()));
            }
            <sha2::Sha256 as sha2::Digest>::digest(&nonce_raw).to_vec()
        }
        None => {
            let mut s = vec![0u8; 32];
            rand::RngCore::fill_bytes(&mut rand::rngs::OsRng, &mut s);
            s
        }
    };
    let info = x3dh::x3dh_info_for_device(device_id);
    let shared_root = x3dh::derive_x3dh_root_key(&dh_secret, &psk, &salt, &info)?;

    let ratchet = DoubleRatchet::init(shared_root);
    dev_session::save_ratchet_cached(state, device_id, &ratchet).await?;

    // First successful handshake promotes enrollment from pending → active.
    let _ = sqlx::query(
        "UPDATE devices SET status = 'active', last_seen_at = NOW() WHERE id = $1 AND status IN ('pending', 'offline')",
    )
    .bind(device_id)
    .execute(&state.db)
    .await;

    let _ = audit::record_event(
        &state.db,
        &format!("device:{device_id}"),
        "device.handshake",
        &format!("device:{device_id}"),
        json!({ "protocol": "x3dh-lite-v1" }),
    )
    .await;

    Ok(HandshakeResponse {
        server_pub: B64.encode(server_pub),
        salt: B64.encode(&salt),
    })
}
