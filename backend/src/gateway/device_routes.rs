use axum::body::Bytes;
use axum::extract::State;
use axum::http::{HeaderMap, Method, Uri};
use axum::Json;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::sync::Arc;
use uuid::Uuid;

use crate::artifact::s3;
use crate::audit;
use crate::auth::device_auth::verify_device_request;
use crate::crypto::ratchet::RatchetMessage;
use crate::device::handshake as dev_handshake;
use crate::device::session as dev_session;
use crate::error::{ApiError, AppResult};
use crate::gateway::rate_limit::check_sliding_window_rate_limit;
use crate::state::AppState;
use crate::task::composer;
use crate::task::lease;
use crate::task::results;
use sha2::Digest as _;

async fn ensure_device_not_revoked(pool: &sqlx::PgPool, device_id: Uuid) -> AppResult<()> {
    let status: Option<String> = sqlx::query_scalar("SELECT status FROM devices WHERE id = $1")
        .bind(device_id)
        .fetch_optional(pool)
        .await?;
    match status.as_deref() {
        None => Err(ApiError::NotFound("unknown device".into())),
        Some("revoked") => Err(ApiError::Forbidden("device is revoked".into())),
        Some(_) => Ok(()),
    }
}

async fn record_mdm_policy_ack(
    pool: &sqlx::PgPool,
    device_id: Uuid,
    result: &serde_json::Value,
) -> AppResult<()> {
    if result.get("capability").and_then(|v| v.as_str()) != Some("mdm_policy_apply") {
        return Ok(());
    }
    let payload = result.get("result").unwrap_or(&serde_json::Value::Null);
    let assignment_id = payload
        .get("assignment_id")
        .and_then(|v| v.as_str())
        .and_then(|v| Uuid::parse_str(v).ok())
        .ok_or_else(|| ApiError::BadRequest("MDM acknowledgement missing valid assignment_id".into()))?;
    let policy_id = payload
        .get("policy_id")
        .and_then(|v| v.as_str())
        .and_then(|v| Uuid::parse_str(v).ok())
        .ok_or_else(|| ApiError::BadRequest("MDM acknowledgement missing valid policy_id".into()))?;
    let version = payload
        .get("version")
        .and_then(|v| v.as_i64())
        .ok_or_else(|| ApiError::BadRequest("MDM acknowledgement missing valid version".into()))?;
    let body_sha256 = payload
        .get("body_sha256")
        .and_then(|v| v.as_str())
        .ok_or_else(|| ApiError::BadRequest("MDM acknowledgement missing body_sha256".into()))?;
    let applied = payload.get("ok").and_then(|v| v.as_bool()).unwrap_or(false)
        && payload.get("status").and_then(|v| v.as_str()) == Some("applied");
    let error = payload.get("error").and_then(|v| v.as_str());
    let updated = sqlx::query(
        r#"UPDATE mdm_policy_assignments a
           SET status = CASE WHEN $6 THEN 'applied' ELSE 'failed' END,
               applied_version = CASE WHEN $6 THEN $4 ELSE a.applied_version END,
               acknowledged_at = NOW(),
               attempt_count = a.attempt_count + 1,
               last_error = CASE WHEN $6 THEN NULL ELSE COALESCE($7, 'policy_application_failed') END,
               updated_at = NOW()
           FROM mdm_policies p
           WHERE a.id = $1 AND a.device_id = $2 AND a.policy_id = $3
             AND a.revoked_at IS NULL AND p.id = a.policy_id
             AND p.id = $3 AND p.version = $4 AND p.body_sha256 = $5"#,
    )
    .bind(assignment_id)
    .bind(device_id)
    .bind(policy_id)
    .bind(version)
    .bind(body_sha256)
    .bind(applied)
    .bind(error)
    .execute(pool)
    .await?;
    if updated.rows_affected() == 0 {
        return Err(ApiError::Forbidden(
            "MDM policy acknowledgement does not match an active assignment for this device".into(),
        ));
    }
    Ok(())
}

#[derive(Deserialize)]
pub struct PollRequest {
    pub device_id: Uuid,
    pub max_commands: Option<i64>,
    #[serde(default)]
    pub queued_results: Vec<RatchetMessage>,
}

#[derive(Deserialize)]
pub struct TelemetryRequest {
    pub task_id: Uuid,
    pub capability: String,
    pub encrypted_payload: RatchetMessage,
}

#[derive(Deserialize)]
pub struct UploadChunkRequest {
    pub task_id: Option<Uuid>,
    #[serde(default = "default_upload_kind")]
    pub kind: String,
    #[serde(default)]
    pub transfer_id: Option<Uuid>,
    pub chunk_index: u32,
    pub total_chunks: u32,
    pub data_b64: String,
    #[serde(default)]
    pub file_sha256: Option<String>,
    #[serde(default)]
    pub total_bytes: Option<i64>,
    #[serde(default)]
    pub mime_type: Option<String>,
    #[serde(default)]
    pub filename: Option<String>,
}

const UPLOAD_TTL_SEC: u64 = 604_800;
const UPLOAD_CLAIM_TTL_SEC: u64 = 3_600;

fn default_upload_kind() -> String {
    "file".to_string()
}

#[derive(Serialize)]
pub struct PollResponse {
    pub commands: Vec<RatchetMessage>,
}

pub async fn handshake_endpoint(
    State(state): State<Arc<AppState>>,
    method: Method,
    uri: Uri,
    headers: HeaderMap,
    body: Bytes,
) -> AppResult<Json<dev_handshake::HandshakeResponse>> {
    let verified =
        verify_device_request(&state, &headers, method.as_str(), uri.path(), &body).await?;
    check_sliding_window_rate_limit(
        &state,
        &format!("dev:handshake:{}", verified.device_id),
        30,
        60,
    )
    .await?;
    ensure_device_not_revoked(&state.db, verified.device_id).await?;

    let req: dev_handshake::HandshakeRequest = serde_json::from_slice(&body)
        .map_err(|e| ApiError::BadRequest(format!("invalid handshake json: {e}")))?;

    let resp = dev_handshake::process_device_handshake(&state, verified.device_id, req).await?;
    Ok(Json(resp))
}

pub async fn attestation_endpoint(
    State(state): State<Arc<AppState>>,
    method: Method,
    uri: Uri,
    headers: HeaderMap,
    body: Bytes,
) -> AppResult<Json<serde_json::Value>> {
    let verified =
        verify_device_request(&state, &headers, method.as_str(), uri.path(), &body).await?;
    check_sliding_window_rate_limit(&state, &format!("dev:attest:{}", verified.device_id), 20, 60)
        .await?;
    ensure_device_not_revoked(&state.db, verified.device_id).await?;

    let report: serde_json::Value = serde_json::from_slice(&body).unwrap_or_else(|_| json!({}));
    let rooted = report.get("rooted").and_then(|v| v.as_bool()).unwrap_or(false);
    let emulator = report
        .get("emulator")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let debugger = report
        .get("debugger")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let signature_ok = report
        .get("signature_ok")
        .and_then(|v| v.as_bool())
        .unwrap_or(true);
    let play_token = report
        .get("play_integrity_token")
        .and_then(|v| v.as_str())
        .unwrap_or("");

    let compromised = rooted || emulator || debugger || !signature_ok;
    let play_required = std::env::var("PLAY_INTEGRITY_ENABLED").ok().as_deref() == Some("1");
    let play_ok = if play_required {
        !play_token.is_empty()
    } else {
        true
    };

    let attested = !compromised && play_ok;
    let _ = audit::record_event(
        &state.db,
        &format!("device:{}", verified.device_id),
        "device.attestation",
        &format!("device:{}", verified.device_id),
        json!({
            "attested": attested, "rooted": rooted, "emulator": emulator,
            "debugger": debugger, "signature_ok": signature_ok,
            "play_token_present": !play_token.is_empty(),
        }),
    )
    .await;

    if compromised {
        let _ = sqlx::query(
            "UPDATE devices SET status = CASE WHEN status = 'revoked' THEN status ELSE 'compromised' END WHERE id = $1",
        )
        .bind(verified.device_id)
        .execute(&state.db)
        .await;
    }

    Ok(Json(json!({
        "attested": attested, "device_id": verified.device_id,
        "compromised": compromised, "play_required": play_required,
        "reason": if attested { "ok" } else if compromised { "integrity_failed" } else { "play_integrity_missing" },
    })))
}

pub async fn poll_endpoint(
    State(state): State<Arc<AppState>>,
    method: Method,
    uri: Uri,
    headers: HeaderMap,
    body: Bytes,
) -> AppResult<Json<PollResponse>> {
    let verified =
        verify_device_request(&state, &headers, method.as_str(), uri.path(), &body).await?;
    check_sliding_window_rate_limit(&state, &format!("dev:poll:{}", verified.device_id), 90, 60)
        .await?;
    ensure_device_not_revoked(&state.db, verified.device_id).await?;

    let req: PollRequest = serde_json::from_slice(&body)
        .map_err(|e| ApiError::BadRequest(format!("invalid poll json: {e}")))?;
    if req.device_id != verified.device_id {
        return Err(ApiError::Forbidden(
            "device_id mismatch with authenticated header".into(),
        ));
    }

    let ratchet_lock = dev_session::ratchet_lock(verified.device_id);
    let _ratchet_guard = ratchet_lock.lock().await;
    let mut ratchet = dev_session::get_or_load_ratchet(&state, verified.device_id).await?;
    let mut decoded: Vec<serde_json::Value> = Vec::with_capacity(req.queued_results.len());
    for msg in req.queued_results.iter() {
        let plain = ratchet
            .decrypt(msg, verified.device_id.as_bytes())
            .map_err(|_| {
                ApiError::Unauthorized("queued result failed to decrypt; re-handshake".into())
            })?;
        let result: serde_json::Value = serde_json::from_slice(&plain)
            .map_err(|_| ApiError::BadRequest("decrypted queued result is not json".into()))?;
        decoded.push(result);
    }
    if !decoded.is_empty() {
        dev_session::save_ratchet_cached(&state, verified.device_id, &ratchet).await?;
    }
    for result in decoded.iter() {
        results::apply_device_result(
            &state.db,
            &state.config.master_key,
            verified.device_id,
            result,
        )
        .await?;
        record_mdm_policy_ack(&state.db, verified.device_id, result).await?;
    }

    let _ = sqlx::query(
        "UPDATE devices SET last_seen_at = NOW(), status = CASE WHEN status = 'offline' THEN 'active' ELSE status END WHERE id = $1 AND status <> 'revoked'",
    )
    .bind(verified.device_id)
    .execute(&state.db)
    .await;

    let limit = req.max_commands.unwrap_or(5).clamp(1, 25);
    let leased_tasks = lease::lease_queued_tasks(
        &state.db,
        verified.device_id,
        limit,
        state.config.task_lease_sec as i64,
    )
    .await?;

    let mut encrypted_commands = Vec::with_capacity(leased_tasks.len());
    for task in leased_tasks {
        let envelope = composer::build_command_envelope(
            task.id,
            &task.capability,
            task.priority,
            task.payload_json,
        );
        let env_bytes = serde_json::to_vec(&envelope)
            .map_err(|e| ApiError::Internal(format!("envelope serialize error: {e}")))?;
        let ct = ratchet.encrypt(&env_bytes, verified.device_id.as_bytes())?;
        encrypted_commands.push(ct);
    }
    dev_session::save_ratchet_cached(&state, verified.device_id, &ratchet).await?;

    Ok(Json(PollResponse {
        commands: encrypted_commands,
    }))
}

pub async fn telemetry_endpoint(
    State(state): State<Arc<AppState>>,
    method: Method,
    uri: Uri,
    headers: HeaderMap,
    body: Bytes,
) -> AppResult<axum::http::StatusCode> {
    let verified =
        verify_device_request(&state, &headers, method.as_str(), uri.path(), &body).await?;
    check_sliding_window_rate_limit(
        &state,
        &format!("dev:telemetry:{}", verified.device_id),
        120,
        60,
    )
    .await?;
    ensure_device_not_revoked(&state.db, verified.device_id).await?;

    let req: TelemetryRequest = serde_json::from_slice(&body)
        .map_err(|e| ApiError::BadRequest(format!("invalid telemetry json: {e}")))?;

    let owned: bool =
        sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM tasks WHERE id = $1 AND device_id = $2)")
            .bind(req.task_id)
            .bind(verified.device_id)
            .fetch_one(&state.db)
            .await?;
    if !owned {
        return Err(ApiError::Forbidden(
            "task does not belong to this device".into(),
        ));
    }

    let ratchet_lock = dev_session::ratchet_lock(verified.device_id);
    let _ratchet_guard = ratchet_lock.lock().await;
    let mut ratchet = dev_session::get_or_load_ratchet(&state, verified.device_id).await?;
    let plain = ratchet.decrypt(&req.encrypted_payload, verified.device_id.as_bytes())?;
    dev_session::save_ratchet_cached(&state, verified.device_id, &ratchet).await?;

    let result: serde_json::Value = serde_json::from_slice(&plain)
        .map_err(|_| ApiError::BadRequest("decrypted telemetry is not json".into()))?;
    let inner_task = result
        .get("task_id")
        .and_then(|v| v.as_str())
        .and_then(|s| Uuid::parse_str(s).ok());
    if inner_task != Some(req.task_id) {
        return Err(ApiError::BadRequest(
            "task_id does not match the encrypted result".into(),
        ));
    }

    results::apply_device_result(
        &state.db,
        &state.config.master_key,
        verified.device_id,
        &result,
    )
    .await?;
    record_mdm_policy_ack(&state.db, verified.device_id, &result).await?;
    Ok(axum::http::StatusCode::OK)
}

pub async fn upload_chunk_endpoint(
    State(state): State<Arc<AppState>>,
    method: Method,
    uri: Uri,
    headers: HeaderMap,
    body: Bytes,
) -> AppResult<Json<serde_json::Value>> {
    let verified =
        verify_device_request(&state, &headers, method.as_str(), uri.path(), &body).await?;
    check_sliding_window_rate_limit(
        &state,
        &format!("dev:upload:{}", verified.device_id),
        180,
        60,
    )
    .await?;
    ensure_device_not_revoked(&state.db, verified.device_id).await?;

    let req: UploadChunkRequest = serde_json::from_slice(&body)
        .map_err(|e| ApiError::BadRequest(format!("invalid upload json: {e}")))?;

    if req.total_chunks == 0 || req.total_chunks > 100_000 || req.chunk_index >= req.total_chunks {
        return Err(ApiError::BadRequest(
            "chunk_index out of range for total_chunks".into(),
        ));
    }
    if let Some(sha) = &req.file_sha256 {
        if sha.len() != 64 || !sha.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err(ApiError::BadRequest(
                "file_sha256 must be 64 hex characters".into(),
            ));
        }
    }
    if matches!(req.total_bytes, Some(n) if n < 0) {
        return Err(ApiError::BadRequest(
            "total_bytes must be non-negative".into(),
        ));
    }
    if req.kind.is_empty()
        || req.kind.len() > 32
        || !req
            .kind
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b == b'_')
    {
        return Err(ApiError::BadRequest("invalid upload kind".into()));
    }

    use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
    let raw_bytes = B64
        .decode(req.data_b64.trim())
        .map_err(|e| ApiError::BadRequest(format!("invalid chunk base64: {e}")))?;
    if raw_bytes.is_empty() {
        return Err(ApiError::BadRequest("empty chunk".into()));
    }

    let artifact_id = Uuid::new_v4();
    let transfer_id = req
        .transfer_id
        .ok_or_else(|| ApiError::BadRequest("transfer_id is required".into()))?;
    let group_id = transfer_id;
    check_sliding_window_rate_limit(
        &state,
        &format!("dev:upload:{}:{}", verified.device_id, transfer_id),
        240,
        60,
    )
    .await?;
    let dev = verified.device_id;
    let base_key = format!("devices/{}/{}/{}", dev, req.kind, group_id);
    let chunk_key = format!("{}/{}_of_{}", base_key, req.chunk_index, req.total_chunks);
    s3::put_encrypted_artifact(
        &state.s3,
        &state.config.s3_bucket,
        &chunk_key,
        &state.config.master_key,
        &raw_bytes,
    )
    .await?;

    let mut redis_conn = state.redis.clone();
    let total_key = format!("upload:{}:{}:total", dev, group_id);
    let set_key = format!("upload:{}:{}:chunks", dev, group_id);
    let done_key = format!("upload:{}:{}:done", dev, group_id);

    let created: Option<String> = redis::cmd("SET")
        .arg(&total_key)
        .arg(req.total_chunks)
        .arg("NX")
        .arg("EX")
        .arg(UPLOAD_TTL_SEC)
        .query_async(&mut redis_conn)
        .await?;
    let is_new = created.is_some();
    let stored_total: String = redis::cmd("GET")
        .arg(&total_key)
        .query_async(&mut redis_conn)
        .await?;
    if stored_total != req.total_chunks.to_string() {
        return Err(ApiError::BadRequest(
            "total_chunks conflicts with transfer".into(),
        ));
    }

    let set_exists: i64 = redis::cmd("EXISTS")
        .arg(&set_key)
        .query_async(&mut redis_conn)
        .await?;
    if !is_new && set_exists == 0 {
        for idx in 0..req.total_chunks {
            let key = format!("{}/{}_of_{}", base_key, idx, req.total_chunks);
            if s3::object_exists(&state.s3, &state.config.s3_bucket, &key).await? {
                let _: i64 = redis::cmd("SADD")
                    .arg(&set_key)
                    .arg(idx)
                    .query_async(&mut redis_conn)
                    .await?;
            }
        }
    }

    let _: i64 = redis::cmd("SADD")
        .arg(&set_key)
        .arg(req.chunk_index)
        .query_async(&mut redis_conn)
        .await?;
    for k in [&total_key, &set_key] {
        let _: i64 = redis::cmd("EXPIRE")
            .arg(k)
            .arg(UPLOAD_TTL_SEC)
            .query_async(&mut redis_conn)
            .await?;
    }
    let received: i64 = redis::cmd("SCARD")
        .arg(&set_key)
        .query_async(&mut redis_conn)
        .await?;
    if received < req.total_chunks as i64 {
        return Ok(Json(json!({
            "ok": true, "complete": false, "received": received, "total_chunks": req.total_chunks
        })));
    }

    let claimed: Option<String> = redis::cmd("SET")
        .arg(&done_key)
        .arg("1")
        .arg("NX")
        .arg("EX")
        .arg(UPLOAD_CLAIM_TTL_SEC)
        .query_async(&mut redis_conn)
        .await?;
    if claimed.is_none() {
        return Ok(Json(
            json!({ "ok": true, "complete": false, "assembling": true }),
        ));
    }

    let manifest_key = format!("{}/manifest", base_key);
    let existing: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM loot WHERE object_key = $1")
            .bind(&manifest_key)
            .fetch_optional(&state.db)
            .await?;
    if let Some(existing_id) = existing {
        let _: i64 = redis::cmd("DEL")
            .arg(&set_key)
            .arg(&total_key)
            .arg(&done_key)
            .query_async(&mut redis_conn)
            .await?;
        return Ok(Json(
            json!({ "ok": true, "complete": true, "artifact_id": existing_id }),
        ));
    }

    let (sha_hex, size, wrapped_dek) =
        match assemble_transfer(&state, &base_key, req.total_chunks).await {
            Ok(v) => v,
            Err(e) => {
                let _: i64 = redis::cmd("DEL")
                    .arg(&done_key)
                    .query_async(&mut redis_conn)
                    .await
                    .unwrap_or(0);
                return Err(e);
            }
        };
    if let Some(declared) = &req.file_sha256 {
        let size_ok = req.total_bytes.map_or(true, |n| n == size);
        if !declared.eq_ignore_ascii_case(&sha_hex) || !size_ok {
            let _: i64 = redis::cmd("DEL")
                .arg(&set_key)
                .arg(&total_key)
                .arg(&done_key)
                .query_async(&mut redis_conn)
                .await
                .unwrap_or(0);
            return Err(ApiError::BadRequest(
                "uploaded chunks do not match declared file hash or size".into(),
            ));
        }
    }

    sqlx::query(
        r#"
        INSERT INTO loot (id, device_id, task_id, kind, bucket, object_key, size_bytes, sha256_hex, wrapped_dek, mime_type, filename, review_state)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'kept')
        ON CONFLICT (object_key) DO NOTHING
        "#,
    )
    .bind(artifact_id)
    .bind(dev)
    .bind(req.task_id)
    .bind(&req.kind)
    .bind(&state.config.s3_bucket)
    .bind(&manifest_key)
    .bind(size)
    .bind(&sha_hex)
    .bind(&wrapped_dek)
    .bind(req.mime_type.as_deref())
    .bind(req.filename.as_deref())
    .execute(&state.db)
    .await?;

    let _: i64 = redis::cmd("DEL")
        .arg(&set_key)
        .arg(&total_key)
        .arg(&done_key)
        .query_async(&mut redis_conn)
        .await?;

    Ok(Json(json!({
        "ok": true, "complete": true, "artifact_id": artifact_id, "sha256": sha_hex
    })))
}

// Merges chunks into ONE object at {base}/assembled, deletes chunk objects, writes a manifest
// carrying assembled_key so preview/download read a single object. Chunks never leak.
async fn assemble_transfer(
    state: &AppState,
    base_key: &str,
    total_chunks: u32,
) -> AppResult<(String, i64, Vec<u8>)> {
    let mut hasher = sha2::Sha256::new();
    let mut merged: Vec<u8> = Vec::new();
    for idx in 0..total_chunks {
        let key = format!("{}/{}_of_{}", base_key, idx, total_chunks);
        let part = s3::get_decrypted_artifact(
            &state.s3,
            &state.config.s3_bucket,
            &key,
            &state.config.master_key,
        )
        .await?;
        sha2::Digest::update(&mut hasher, &part);
        merged.extend_from_slice(&part);
    }
    let sha_hex = hex::encode(sha2::Digest::finalize(hasher));
    let size = merged.len() as i64;

    let (_, wrapped_dek) = s3::put_encrypted_artifact(
        &state.s3,
        &state.config.s3_bucket,
        &format!("{}/assembled", base_key),
        &state.config.master_key,
        &merged,
    )
    .await?;

    let manifest = json!({
        "total_chunks": total_chunks,
        "size_bytes": size,
        "sha256": sha_hex,
        "assembled_key": format!("{}/assembled", base_key),
    })
    .to_string();
    s3::put_encrypted_artifact(
        &state.s3,
        &state.config.s3_bucket,
        &format!("{}/manifest", base_key),
        &state.config.master_key,
        manifest.as_bytes(),
    )
    .await?;

    for idx in 0..total_chunks {
        let chunk_key = format!("{}/{}_of_{}", base_key, idx, total_chunks);
        if let Err(e) = s3::delete_object(&state.s3, &state.config.s3_bucket, &chunk_key).await {
            tracing::warn!(key = %chunk_key, "assemble_transfer: chunk delete failed: {e}");
        }
    }

    Ok((sha_hex, size, wrapped_dek))
}
