use axum::extract::{Path, Query, State};
use axum::Json;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::Row;
use std::collections::HashMap;
use std::sync::Arc;
use uuid::Uuid;

use crate::artifact::s3;
use crate::audit::{self, publish, verify};
use crate::auth::rbac::{check_permission, Permission, Role};
use crate::auth::session::Claims;
use crate::deadman;
use crate::device::registry;
use crate::error::{ApiError, AppResult};
use crate::gateway::auth_middleware::AuthenticatedOperator;
use crate::gateway::rate_limit::check_sliding_window_rate_limit;
use crate::state::AppState;
use crate::stream::device_relay;
use crate::task::priority;

#[derive(Deserialize)]
pub struct EnrollDeviceRequest {
    pub label: String,
    pub platform: Option<String>,
    pub operator_pub_hex: String,
    pub server_url: String,
    #[serde(default)]
    pub org_id: Option<String>,
}

pub const CAPABILITY_ALLOWLIST: &[&str] = &[
    "a11y_status", "app_list", "battery_status", "bluetooth_status", "brightness", "call", "call_log",
    "camera_capture", "camera_stream", "camera_video", "clipboard", "contacts", "device_info",
    "device_admin_camera", "device_admin_enable", "device_admin_lock", "device_admin_status",
    "device_admin_wipe", "display_info", "do_grant_permission", "do_hide_app", "do_install_apk",
    "do_kiosk", "do_lock", "do_provision", "do_install_status", "do_reboot", "do_restriction", "do_status", "do_uninstall",
    "do_wipe", "mdm_policy_apply", "file_delete", "file_download", "file_list", "file_upload", "keyguard_status",
    "keyinject", "ksu_exec", "ksu_module_install", "ksu_modules", "ksu_payload_run", "ksu_status",
    "location", "location_continuous", "media_scan", "memory_info", "mic_record", "mic_stream",
    "network", "notify_send", "open_url", "package_info", "ping", "proc_list", "ringer_volume",
    "root_shell", "root_status", "screen_capture", "screen_stream", "screenshot", "keep_capture", "discard_capture", "self_destruct",
    "sensor_list", "settings_read", "shell", "sms_list", "sms_send", "storage_stats", "sys_stats",
    "telephony_info", "ui_action", "ui_find", "ui_tree", "vibrate", "vibrate_pattern", "wifi_info",
    "wifi_scan", "wipe", "tts_speak", "accounts_list", "calendar_events", "feature_list", "thermal_status", "mediastore_images", "mediastore_audio", "mediastore_video", "speech_recognize", "download_enqueue", "download_query", "clipboard_set", "app_usage", "running_services", "foreground_app", "nfc_status", "locale_info", "flashlight", "sensor_read", "call_state", "sim_info", "intent_launch", "net_capabilities", "uptime_info", "notifications_active",
    "do_camera_policy", "do_screen_capture_policy", "do_status_bar", "do_keyguard",
    "do_mute", "do_password_policy", "do_suspend_app", "do_clear_app_data",
    "do_uninstall_block", "do_global_setting", "do_compliance", "do_harden",
    "do_auto_time", "do_os_update_policy", "do_wifi_config", "work_profile_status", "geofence_check",
];

pub const DESTRUCTIVE_CAPABILITIES: &[&str] = &[
    "do_wifi_config", "do_os_update_policy", "do_auto_time", "do_harden", "do_global_setting", "do_uninstall_block",
    "do_clear_app_data", "do_suspend_app", "do_password_policy", "do_mute", "do_keyguard", "do_status_bar",
    "do_screen_capture_policy", "do_camera_policy", "do_restriction", "do_install_apk", "do_uninstall", "do_hide_app",
    "do_kiosk", "do_grant_permission", "do_reboot", "do_wipe", "do_lock", "device_admin_lock",
    "device_admin_wipe", "device_admin_camera", "wipe", "self_destruct", "root_shell", "shell",
    "file_delete", "file_upload", "ksu_exec", "ksu_module_install", "ksu_payload_run", "ui_action",
    "ringer_volume", "brightness", "vibrate_pattern", "download_enqueue", "clipboard_set", "flashlight",
    "intent_launch", "mdm_policy_apply", "do_install_status",
];

#[derive(Deserialize)]
pub struct CreateTaskRequest {
    pub device_id: Uuid,
    pub capability: String,
    pub priority: Option<i32>,
    pub payload: Option<serde_json::Value>,
    pub idempotency_key: Option<String>,
    pub mfa_code: Option<String>,
}

#[derive(Deserialize)]
pub struct ArmDeadmanRequest {
    pub threshold: i32,
    pub total_shares: i32,
}

#[derive(Deserialize)]
pub struct RecoverDeadmanRequest {
    pub shares: Vec<String>,
}

#[derive(Serialize)]
pub struct LootSummary {
    pub id: Uuid,
    pub device_id: Uuid,
    pub kind: String,
    pub size_bytes: i64,
    pub sha256_hex: String,
    pub mime_type: Option<String>,
    pub filename: Option<String>,
    pub review_state: String,
}

fn require_verified_role(claims: &Claims, perm: Permission) -> AppResult<Role> {
    let role = Role::from_str(&claims.role)?;
    if !claims.mfa && role != Role::BreakGlass {
        return Err(ApiError::Forbidden("mfa verification required".into()));
    }
    check_permission(&role, perm)?;
    Ok(role)
}

async fn operator_member_orgs(state: &AppState, claims: &Claims) -> AppResult<Vec<Uuid>> {
    let operator_id = Uuid::parse_str(&claims.sub)
        .map_err(|_| ApiError::Unauthorized("invalid operator subject".into()))?;
    let orgs: Vec<Uuid> = sqlx::query_scalar(
        "SELECT m.org_id FROM operator_org_memberships m JOIN organizations o ON o.id = m.org_id WHERE m.operator_id = $1 AND o.active = TRUE",
    )
    .bind(operator_id)
    .fetch_all(&state.db)
    .await?;
    Ok(orgs)
}

async fn ensure_device_in_operator_org(state: &AppState, claims: &Claims, device_id: Uuid) -> AppResult<()> {
    let role = Role::from_str(&claims.role)?;
    if role == Role::Admin || role == Role::BreakGlass {
        return Ok(());
    }
    let orgs = operator_member_orgs(state, claims).await?;
    if orgs.is_empty() {
        return Err(ApiError::Forbidden("operator has no active organization membership".into()));
    }
    let dev_org: Option<Option<Uuid>> = sqlx::query_scalar("SELECT org_id FROM devices WHERE id = $1")
        .bind(device_id)
        .fetch_optional(&state.db)
        .await?;
    match dev_org {
        None => Err(ApiError::NotFound("unknown device".into())),
        Some(Some(org_id)) if orgs.contains(&org_id) => Ok(()),
        _ => Err(ApiError::Forbidden("device outside authorized organization".into())),
    }
}

pub async fn get_device(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Path(device_id): Path<Uuid>,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::ManageDevices)?;
    ensure_device_in_operator_org(&state, &claims, device_id).await?;
    let device = registry::get_device(&state.db, device_id)
        .await?
        .ok_or_else(|| ApiError::BadRequest("unknown device".into()))?;
    Ok(Json(json!({ "device": device })))
}

pub async fn list_devices(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::ManageDevices)?;
    let list = registry::list_devices(&state.db).await?;
    let role = Role::from_str(&claims.role)?;
    if role == Role::Admin || role == Role::BreakGlass {
        return Ok(Json(json!({ "devices": list })));
    }
    let orgs = operator_member_orgs(&state, &claims).await?;
    let org_device_ids: Vec<Uuid> = if orgs.is_empty() {
        Vec::new()
    } else {
        sqlx::query_scalar("SELECT id FROM devices WHERE org_id = ANY($1)")
            .bind(&orgs)
            .fetch_all(&state.db)
            .await?
    };
    let filtered: Vec<_> = list
        .into_iter()
        .filter(|d| org_device_ids.contains(&d.id))
        .collect();
    Ok(Json(json!({ "devices": filtered })))
}

pub async fn enroll_device(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Json(req): Json<EnrollDeviceRequest>,
) -> AppResult<Json<registry::EnrolledDevice>> {
    require_verified_role(&claims, Permission::ManageDevices)?;
    let platform = req.platform.unwrap_or_else(|| "android".to_string());
    let operator_pub = req.operator_pub_hex.trim().to_ascii_lowercase();
    if operator_pub.len() != 64 || !operator_pub.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(ApiError::BadRequest("operator_pub_hex must be 32 bytes as 64 hex characters".into()));
    }
    let server_url = req.server_url.trim().trim_end_matches('/').to_string();
    let origin_ok = server_url.strip_prefix("https://").is_some_and(|host| {
        !host.is_empty() && !host.contains('/') && !host.contains('?') && !host.contains(char::is_whitespace)
    });
    if !origin_ok {
        return Err(ApiError::BadRequest("server_url must be an https origin such as https://host".into()));
    }
    let org = authorized_mdm_org(&state, &claims, req.org_id.as_deref()).await?;
    let enrolled = registry::enroll_device(
        &state.db, &state.config.master_key, &req.label, &platform, &operator_pub, &server_url,
    ).await?;
    let org_uuid = Uuid::parse_str(&org)
        .map_err(|_| ApiError::Internal("resolved organization id is invalid".into()))?;
    sqlx::query("UPDATE devices SET org_id=$1 WHERE id=$2")
        .bind(org_uuid).bind(enrolled.id).execute(&state.db).await?;
    let _ = audit::record_event(
        &state.db, &format!("operator:{}", claims.email), "device.enroll",
        &format!("device:{}", enrolled.id),
        json!({ "label": req.label, "platform": platform, "org_id": org_uuid }),
    ).await;
    Ok(Json(enrolled))
}

#[derive(Deserialize)]
pub struct RevokeDeviceBody {
    #[serde(default)]
    pub reason: Option<String>,
    #[serde(default)]
    pub wipe_on_revoke: bool,
    #[serde(default)]
    pub mfa_code: Option<String>,
}

pub async fn ping_device(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Path(device_id): Path<Uuid>,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::DispatchTasks)?;
    ensure_device_in_operator_org(&state, &claims, device_id).await?;
    let status: Option<String> = sqlx::query_scalar("SELECT status FROM devices WHERE id = $1")
        .bind(device_id).fetch_optional(&state.db).await?;
    match status.as_deref() {
        None => return Err(ApiError::BadRequest("unknown device".into())),
        Some("revoked") | Some("pending_revoke") => {
            return Err(ApiError::Forbidden("device is not active".into()))
        }
        _ => {}
    }
    sqlx::query(
        r#"INSERT INTO tasks (id, device_id, capability, priority, payload_json, idempotency_key, state)
           VALUES ($1, $2, 'ping', 5, $3, $4, 'queued')"#,
    )
    .bind(Uuid::new_v4()).bind(device_id).bind(json!({}))
    .bind(format!("ping:{device_id}:{}", Uuid::new_v4()))
    .execute(&state.db).await?;
    Ok(Json(json!({ "ok": true, "queued": true })))
}

pub async fn cancel_task(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Path(task_id): Path<Uuid>,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::DispatchTasks)?;
    let dev_id: Option<Uuid> = sqlx::query_scalar("SELECT device_id FROM tasks WHERE id = $1")
        .bind(task_id).fetch_optional(&state.db).await?;
    let dev_id = dev_id.ok_or_else(|| ApiError::BadRequest("task not found or not cancellable".into()))?;
    ensure_device_in_operator_org(&state, &claims, dev_id).await?;
    let res = sqlx::query(
        "UPDATE tasks SET state = 'cancelled', updated_at = NOW() WHERE id = $1 AND state IN ('queued', 'leased')",
    ).bind(task_id).execute(&state.db).await?;
    if res.rows_affected() == 0 {
        return Err(ApiError::BadRequest("task not found or not cancellable".into()));
    }
    audit::record_event(
        &state.db, &format!("operator:{}", claims.email), "task.cancel",
        &format!("task:{task_id}"), json!({}),
    ).await?;
    Ok(Json(json!({ "ok": true, "cancelled": task_id })))
}

pub async fn revoke_device(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Path(device_id): Path<Uuid>,
    Json(body): Json<RevokeDeviceBody>,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::ManageDevices)?;
    ensure_device_in_operator_org(&state, &claims, device_id).await?;
    if body.wipe_on_revoke {
        require_verified_role(&claims, Permission::DestructiveCommands)?;
        let code = body.mfa_code.as_deref().ok_or_else(|| {
            ApiError::BadRequest("fresh mfa code required for wipe_on_revoke".into())
        })?;
        let op_row = sqlx::query("SELECT mfa_secret_hex FROM operators WHERE id::text = $1")
            .bind(claims.sub.to_string()).fetch_optional(&state.db).await?
            .ok_or_else(|| ApiError::NotFound("operator not found".into()))?;
        let secret_str: Option<String> = op_row.get("mfa_secret_hex");
        let secret_bytes = secret_str
            .and_then(|s| hex::decode(s).ok()).filter(|b| !b.is_empty())
            .ok_or_else(|| ApiError::Unauthorized("mfa is not configured for this operator".into()))?;
        if !crate::auth::mfa::verify_totp(&secret_bytes, code) {
            return Err(ApiError::Unauthorized("invalid mfa code".into()));
        }

        let dev_row = sqlx::query("SELECT hmac_key_enc FROM devices WHERE id = $1")
            .bind(device_id).fetch_optional(&state.db).await?
            .ok_or_else(|| ApiError::NotFound("unknown device".into()))?;
        let enc_key: Vec<u8> = dev_row.get("hmac_key_enc");
        let raw_key = crate::crypto::dek::unwrap_key(&state.config.master_key, &enc_key)?;
        let ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_err(|_| ApiError::Internal("clock error".into()))?.as_secs();
        let mut mac = <hmac::Hmac<sha2::Sha256> as hmac::Mac>::new_from_slice(&raw_key)
            .map_err(|_| ApiError::Internal("bad device key".into()))?;
        hmac::Mac::update(&mut mac, format!("confirm|wipe|{ts}").as_bytes());
        let token = format!("{}:{}", ts, hex::encode(hmac::Mac::finalize(mac).into_bytes()));

        sqlx::query(
            r#"INSERT INTO tasks (id, device_id, capability, priority, payload_json, idempotency_key, state)
               VALUES ($1, $2, 'wipe', 5, $3, $4, 'queued')"#,
        )
        .bind(Uuid::new_v4()).bind(device_id)
        .bind(json!({ "include_files": true, "confirmation_token": token }))
        .bind(format!("wipe-on-revoke:{device_id}:{}", Uuid::new_v4()))
        .execute(&state.db).await?;
        registry::mark_pending_revoke(&state.db, device_id).await?;
    } else {
        registry::revoke_device(&state.db, device_id).await?;
    }
    audit::record_event(
        &state.db, &format!("operator:{}", claims.email), "device.revoke",
        &format!("device:{device_id}"),
        json!({ "reason": body.reason, "wipe_on_revoke": body.wipe_on_revoke }),
    ).await?;
    let status = if body.wipe_on_revoke { "pending_revoke" } else { "revoked" };
    Ok(Json(json!({ "ok": true, "device_id": device_id, "status": status })))
}

pub async fn create_task(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Json(req): Json<CreateTaskRequest>,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::DispatchTasks)?;
    check_sliding_window_rate_limit(&state, &format!("op:tasks:{}", claims.sub), 60, 60).await?;

    if !CAPABILITY_ALLOWLIST.contains(&req.capability.as_str()) {
        return Err(ApiError::BadRequest(format!("unknown capability: {}", req.capability)));
    }

    ensure_device_in_operator_org(&state, &claims, req.device_id).await?;

    // Every task targets a live, non-revoked device (enterprise boundary).
    let device_status: Option<String> = sqlx::query_scalar(
        "SELECT status FROM devices WHERE id = $1",
    )
    .bind(req.device_id)
    .fetch_optional(&state.db)
    .await?;
    match device_status.as_deref() {
        None => return Err(ApiError::NotFound("unknown device".into())),
        Some("revoked") => return Err(ApiError::Forbidden("device is revoked".into())),
        Some(_) => {}
    }

    let prio = req.priority.unwrap_or(5).clamp(1, 10);
    let mut payload = match req.payload.clone() {
        Some(v) if v.is_object() => v,
        Some(v) => json!({ "value": v }),
        None => json!({}),
    };
    let task_id = Uuid::new_v4();

    if DESTRUCTIVE_CAPABILITIES.contains(&req.capability.as_str()) {
        require_verified_role(&claims, Permission::DestructiveCommands)?;
        let code = req.mfa_code.as_deref().ok_or_else(|| {
            ApiError::BadRequest("fresh mfa code required for destructive capability".into())
        })?;
        let op_row = sqlx::query("SELECT mfa_secret_hex FROM operators WHERE id::text = $1")
            .bind(claims.sub.to_string()).fetch_optional(&state.db).await?
            .ok_or_else(|| ApiError::NotFound("operator not found".into()))?;
        let secret_str: Option<String> = op_row.get("mfa_secret_hex");
        let secret_bytes = secret_str
            .and_then(|s| hex::decode(s).ok()).filter(|b| !b.is_empty())
            .ok_or_else(|| ApiError::Unauthorized("mfa is not configured for this operator".into()))?;
        if !crate::auth::mfa::verify_totp(&secret_bytes, code) {
            return Err(ApiError::Unauthorized("invalid mfa code".into()));
        }

        let dev_row = sqlx::query("SELECT hmac_key_enc FROM devices WHERE id = $1")
            .bind(req.device_id).fetch_optional(&state.db).await?
            .ok_or_else(|| ApiError::NotFound("unknown device".into()))?;
        let enc_key: Vec<u8> = dev_row.get("hmac_key_enc");
        let raw_key = crate::crypto::dek::unwrap_key(&state.config.master_key, &enc_key)?;
        let ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_err(|_| ApiError::Internal("clock error".into()))?.as_secs();
        let mut mac = <hmac::Hmac<sha2::Sha256> as hmac::Mac>::new_from_slice(&raw_key)
            .map_err(|_| ApiError::Internal("bad device key".into()))?;
        hmac::Mac::update(&mut mac, format!("confirm|{}|{}", req.capability, ts).as_bytes());
        let token = format!("{}:{}", ts, hex::encode(hmac::Mac::finalize(mac).into_bytes()));
        if let Some(obj) = payload.as_object_mut() {
            obj.insert("confirmation_token".into(), json!(token));
        }
    }

    let row = sqlx::query(
        r#"INSERT INTO tasks (id, device_id, capability, priority, payload_json, idempotency_key, state)
           VALUES ($1, $2, $3, $4, $5, $6, 'queued')
           ON CONFLICT (device_id, idempotency_key) DO UPDATE SET updated_at = NOW()
           RETURNING id, state"#,
    )
    .bind(task_id).bind(req.device_id).bind(&req.capability).bind(prio)
    .bind(&payload).bind(&req.idempotency_key)
    .fetch_one(&state.db).await?;

    let persisted_id: Uuid = row.get("id");
    let task_state: String = row.get("state");
    if persisted_id == task_id {
        metrics::counter!("platform_tasks_total", "capability" => req.capability.clone(), "status" => "queued").increment(1);
        if let Err(e) = device_relay::push_task(
            &state, req.device_id, persisted_id, &req.capability, prio, payload.clone(),
        ).await {
            tracing::warn!(task = %persisted_id, device = %req.device_id, "live task push failed, relying on poll: {e}");
        }
    }

    let subject = priority::nats_subject_for_device(req.device_id, prio);
    let _ = state.nats.publish(
        subject,
        serde_json::to_vec(&json!({ "task_id": persisted_id, "capability": req.capability }))?.into(),
    ).await;

    let correlation_id = crate::mdm::new_correlation_id();
    let _ = crate::mdm::record_privileged(
        &state.db, &format!("operator:{}", claims.email), &format!("{:?}", claims.role),
        "task.create", &format!("task:{persisted_id}"), &correlation_id,
        Some(&req.device_id.to_string()),
        if persisted_id == task_id { "queued" } else { "idempotent_replay" },
        json!({
            "device_id": req.device_id, "capability": req.capability, "priority": prio,
            "task_id": persisted_id, "task_state": task_state, "idempotency_key": req.idempotency_key,
        }),
    ).await;

    Ok(Json(json!({
        "id": persisted_id, "device_id": req.device_id, "capability": req.capability,
        "priority": prio, "state": task_state, "payload": payload,
    })))
}

pub async fn get_task(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Path(task_id): Path<Uuid>,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::DispatchTasks)?;
    let row = sqlx::query(
        "SELECT id, device_id, capability, priority, state, result_json, result_enc FROM tasks WHERE id = $1",
    ).bind(task_id).fetch_optional(&state.db).await?
        .ok_or_else(|| ApiError::BadRequest("unknown task".into()))?;
    let dev_id: Uuid = row.get("device_id");
    ensure_device_in_operator_org(&state, &claims, dev_id).await?;
    Ok(Json(json!({
        "task": {
            "id": row.get::<Uuid, _>("id"),
            "device_id": dev_id,
            "capability": row.get::<String, _>("capability"),
            "priority": row.get::<i32, _>("priority"),
            "state": row.get::<String, _>("state"),
            "result": crate::task::results::stored_result(
                &state.config.master_key,
                row.get::<Option<Vec<u8>>, _>("result_enc"),
                row.get::<Option<serde_json::Value>, _>("result_json"),
            ),
        }
    })))
}

pub async fn list_tasks(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Query(params): Query<HashMap<String, String>>,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::DispatchTasks)?;
    if let Some(dev_str) = params.get("device_id") {
        let dev_id: Uuid = dev_str.parse().map_err(|_| ApiError::BadRequest("invalid device_id".into()))?;
        ensure_device_in_operator_org(&state, &claims, dev_id).await?;
    }
    let state_filter = params.get("state").map(|s| s.as_str()).filter(|s| !s.is_empty() && *s != "ALL");
    let rows = match (params.get("device_id"), state_filter) {
        (Some(dev_str), Some(st)) => {
            let dev_id: Uuid = dev_str.parse().map_err(|_| ApiError::BadRequest("invalid device_id".into()))?;
            sqlx::query(
                "SELECT id, device_id, capability, priority, state, result_json, result_enc, created_at::text AS created_at FROM tasks WHERE device_id = $1 AND state = $2 ORDER BY created_at DESC LIMIT 100",
            ).bind(dev_id).bind(st).fetch_all(&state.db).await?
        }
        (Some(dev_str), None) => {
            let dev_id: Uuid = dev_str.parse().map_err(|_| ApiError::BadRequest("invalid device_id".into()))?;
            sqlx::query(
                "SELECT id, device_id, capability, priority, state, result_json, result_enc, created_at::text AS created_at FROM tasks WHERE device_id = $1 ORDER BY created_at DESC LIMIT 100",
            ).bind(dev_id).fetch_all(&state.db).await?
        }
        (None, Some(st)) => {
            sqlx::query(
                "SELECT id, device_id, capability, priority, state, result_json, result_enc, created_at::text AS created_at FROM tasks WHERE state = $1 ORDER BY created_at DESC LIMIT 100",
            ).bind(st).fetch_all(&state.db).await?
        }
        (None, None) => {
            sqlx::query(
                "SELECT id, device_id, capability, priority, state, result_json, result_enc, created_at::text AS created_at FROM tasks ORDER BY created_at DESC LIMIT 100",
            ).fetch_all(&state.db).await?
        }
    };

    let role = Role::from_str(&claims.role)?;
    let allowed_orgs = if role == Role::Admin || role == Role::BreakGlass {
        None
    } else {
        Some(operator_member_orgs(&state, &claims).await?)
    };

    let mut items = Vec::new();
    for r in rows {
        let dev_id: Uuid = r.get("device_id");
        if let Some(ref orgs) = allowed_orgs {
            let dev_org: Option<Option<Uuid>> = sqlx::query_scalar("SELECT org_id FROM devices WHERE id = $1")
                .bind(dev_id).fetch_optional(&state.db).await?;
            if !dev_org.flatten().is_some_and(|o| orgs.contains(&o)) {
                continue;
            }
        }
        items.push(json!({
            "id": r.get::<Uuid, _>("id"),
            "device_id": dev_id,
            "capability": r.get::<String, _>("capability"),
            "priority": r.get::<i32, _>("priority"),
            "state": r.get::<String, _>("state"),
            "result": crate::task::results::stored_result(
                &state.config.master_key,
                r.get::<Option<Vec<u8>>, _>("result_enc"),
                r.get::<Option<serde_json::Value>, _>("result_json"),
            ),
            "created_at": r.try_get::<String, _>("created_at").ok(),
        }));
    }

    Ok(Json(json!({ "tasks": items })))
}

fn audit_row_json(r: &sqlx::postgres::PgRow) -> serde_json::Value {
    json!({
        "seq": r.get::<i64, _>("seq"),
        "prev_hash": r.get::<String, _>("prev_hash"),
        "actor": r.get::<String, _>("actor"),
        "action": r.get::<String, _>("action"),
        "target_id": r.get::<String, _>("resource"),
        "details": r.get::<serde_json::Value, _>("details_json"),
        "entry_hash": r.get::<String, _>("entry_hash"),
        "timestamp": r.get::<String, _>("created_text"),
    })
}

pub async fn list_audit(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Query(params): Query<HashMap<String, String>>,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::ReadAudit)?;
    let limit: i64 = params.get("limit").and_then(|v| v.parse::<i64>().ok())
        .unwrap_or(50).clamp(1, 500);
    let rows = sqlx::query(
        "SELECT seq, prev_hash, actor, action, resource, details_json, entry_hash, created_at::text AS created_text FROM audit_log ORDER BY seq DESC LIMIT $1",
    ).bind(limit).fetch_all(&state.db).await?;
    let entries: Vec<serde_json::Value> = rows.iter().map(audit_row_json).collect();
    Ok(Json(json!({ "entries": entries })))
}

pub async fn get_audit_entry(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Path(seq): Path<i64>,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::ReadAudit)?;
    let row = sqlx::query(
        "SELECT seq, prev_hash, actor, action, resource, details_json, entry_hash, created_at::text AS created_text FROM audit_log WHERE seq = $1",
    ).bind(seq).fetch_optional(&state.db).await?
        .ok_or_else(|| ApiError::BadRequest("unknown audit entry".into()))?;
    Ok(Json(json!({ "entry": audit_row_json(&row) })))
}

pub async fn get_audit_merkle_proof(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Path(seq): Path<i64>,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::ReadAudit)?;
    let row = sqlx::query(
        "SELECT p.audit_seq, l.entry_hash AS leaf_hash, a.root_hash, p.proof_json FROM merkle_proofs p JOIN merkle_anchors a ON a.id = p.anchor_id JOIN audit_log l ON l.seq = p.audit_seq WHERE p.audit_seq = $1 ORDER BY p.id DESC LIMIT 1",
    ).bind(seq).fetch_optional(&state.db).await?
        .ok_or_else(|| ApiError::BadRequest("no merkle proof for this audit entry".into()))?;
    Ok(Json(json!({
        "seq": row.get::<i64, _>("audit_seq"),
        "leaf_hash": row.get::<String, _>("leaf_hash"),
        "root_hash": row.get::<String, _>("root_hash"),
        "proof": row.get::<serde_json::Value, _>("proof_json"),
    })))
}

pub async fn verify_audit_endpoint(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
) -> AppResult<Json<verify::AuditVerificationReport>> {
    require_verified_role(&claims, Permission::ReadAudit)?;
    let report = verify::verify_audit_chain(&state.db).await?;
    Ok(Json(report))
}

pub async fn verify_anchor_published(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Path(anchor_id): Path<i64>,
) -> AppResult<Json<publish::AnchorPublishStatus>> {
    require_verified_role(&claims, Permission::ReadAudit)?;
    let status = publish::get_anchor_publish_status(&state.db, anchor_id).await?;
    Ok(Json(status))
}

pub async fn arm_deadman(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Json(req): Json<ArmDeadmanRequest>,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::ManageDeadman)?;
    let share_count = deadman::arm_deadman_switch(
        &state.db, &state.config.master_key, req.threshold, req.total_shares,
        state.config.deadman_heartbeat_sec as i64,
    ).await?;
    let _ = audit::record_event(
        &state.db, &format!("operator:{}", claims.email), "deadman.arm",
        "system:deadman",
        json!({ "threshold": req.threshold, "total_shares": req.total_shares }),
    ).await;
    Ok(Json(json!({ "armed": true, "share_count": share_count })))
}

pub async fn export_deadman_shares(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::ManageDeadman)?;
    let shares = deadman::export_arm_shares(&state.db, &state.config.master_key).await?;
    let _ = audit::record_event(
        &state.db, &format!("operator:{}", claims.email), "deadman.shares_exported",
        "system:deadman", json!({ "share_count": shares.len() }),
    ).await;
    Ok(Json(json!({ "shares": shares })))
}

pub async fn heartbeat_deadman(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::ManageDeadman)?;
    deadman::record_heartbeat(&state.db).await?;
    Ok(Json(json!({ "ok": true })))
}

pub async fn get_deadman_status(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::ManageDeadman)?;
    let row = sqlx::query(
        "SELECT armed, triggered, threshold, total_shares, heartbeat_interval_sec, last_heartbeat_at::text AS last_text, (last_heartbeat_at + heartbeat_interval_sec * INTERVAL '1 second')::text AS next_text FROM deadman_state WHERE id = 1",
    ).fetch_one(&state.db).await?;
    Ok(Json(json!({
        "status": {
            "armed": row.get::<bool, _>("armed"),
            "triggered": row.get::<bool, _>("triggered"),
            "threshold": row.get::<i32, _>("threshold"),
            "total_shares": row.get::<i32, _>("total_shares"),
            "timeout_seconds": row.get::<i64, _>("heartbeat_interval_sec"),
            "last_heartbeat_at": row.get::<String, _>("last_text"),
            "next_heartbeat_due_at": row.get::<String, _>("next_text"),
        }
    })))
}

#[derive(Deserialize)]
pub struct DisarmDeadmanRequest {
    pub shares: Vec<String>,
}

pub async fn disarm_deadman(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Json(req): Json<DisarmDeadmanRequest>,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::ManageDeadman)?;
    let disarmed = deadman::disarm_with_shares(&state.db, &req.shares).await?;
    Ok(Json(json!({ "ok": disarmed })))
}

pub async fn recover_deadman(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Json(req): Json<RecoverDeadmanRequest>,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::ManageDeadman)?;
    let recovered = deadman::recover_with_shares(&state.db, &req.shares).await?;
    Ok(Json(json!({ "ok": recovered })))
}

pub async fn list_loot(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Query(params): Query<HashMap<String, String>>,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::AccessLoot)?;
    if let Some(dev_str) = params.get("device_id") {
        let dev_id: Uuid = dev_str.parse().map_err(|_| ApiError::BadRequest("invalid device_id".into()))?;
        ensure_device_in_operator_org(&state, &claims, dev_id).await?;
    }
    let rows = if let Some(dev_str) = params.get("device_id") {
        let dev_id: Uuid = dev_str.parse().map_err(|_| ApiError::BadRequest("invalid device_id".into()))?;
        sqlx::query(
            "SELECT id, device_id, kind, size_bytes, sha256_hex, mime_type, filename, review_state \
             FROM loot WHERE device_id = $1 AND erased_at IS NULL ORDER BY created_at DESC LIMIT 100",
        ).bind(dev_id).fetch_all(&state.db).await?
    } else {
        sqlx::query(
            "SELECT id, device_id, kind, size_bytes, sha256_hex, mime_type, filename, review_state \
             FROM loot WHERE erased_at IS NULL ORDER BY created_at DESC LIMIT 100",
        ).fetch_all(&state.db).await?
    };

    let role = Role::from_str(&claims.role)?;
    let allowed_orgs = if role == Role::Admin || role == Role::BreakGlass {
        None
    } else {
        Some(operator_member_orgs(&state, &claims).await?)
    };

    let mut items = Vec::new();
    for r in rows {
        let dev_id: Uuid = r.get("device_id");
        if let Some(ref orgs) = allowed_orgs {
            let dev_org: Option<Option<Uuid>> = sqlx::query_scalar("SELECT org_id FROM devices WHERE id = $1")
                .bind(dev_id).fetch_optional(&state.db).await?;
            if !dev_org.flatten().is_some_and(|o| orgs.contains(&o)) {
                continue;
            }
        }
        items.push(json!({
            "id": r.get::<Uuid, _>("id"),
            "device_id": dev_id,
            "kind": r.get::<String, _>("kind"),
            "size_bytes": r.get::<i64, _>("size_bytes"),
            "sha256_hex": r.get::<String, _>("sha256_hex"),
            "sha256": r.get::<String, _>("sha256_hex"),
            "mime_type": r.get::<Option<String>, _>("mime_type"),
            "filename": r.get::<Option<String>, _>("filename"),
            "review_state": r.get::<String, _>("review_state"),
        }));
    }
    Ok(Json(json!({ "loot": items })))
}

pub async fn get_loot(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Path(loot_id): Path<Uuid>,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::AccessLoot)?;
    let row = sqlx::query(
        "SELECT id, device_id, kind, size_bytes, sha256_hex, mime_type, filename, review_state \
         FROM loot WHERE id = $1 AND erased_at IS NULL",
    ).bind(loot_id).fetch_optional(&state.db).await?
        .ok_or_else(|| ApiError::NotFound("loot artifact not found".into()))?;
    let dev_id: Uuid = row.get("device_id");
    ensure_device_in_operator_org(&state, &claims, dev_id).await?;
    let sha = row.get::<String, _>("sha256_hex");
    Ok(Json(json!({
        "artifact": {
            "id": row.get::<Uuid, _>("id"),
            "device_id": dev_id,
            "kind": row.get::<String, _>("kind"),
            "size_bytes": row.get::<i64, _>("size_bytes"),
            "sha256_hex": sha,
            "sha256": sha,
            "mime_type": row.get::<Option<String>, _>("mime_type"),
            "filename": row.get::<Option<String>, _>("filename"),
            "review_state": row.get::<String, _>("review_state"),
        }
    })))
}

#[derive(serde::Deserialize)]
struct LootManifest {
    total_chunks: u32,
    size_bytes: i64,
    #[serde(default)]
    sha256: Option<String>,
    #[serde(default)]
    assembled_key: Option<String>,
}

pub async fn download_loot(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Path(loot_id): Path<Uuid>,
) -> AppResult<axum::response::Response> {
    require_verified_role(&claims, Permission::AccessLoot)?;
    check_sliding_window_rate_limit(&state, &format!("op:loot_decrypt:{}", claims.sub), 15, 60).await?;
    let row = sqlx::query(
        "SELECT device_id, bucket, object_key, mime_type, filename, size_bytes FROM loot WHERE id = $1 AND erased_at IS NULL",
    ).bind(loot_id).fetch_optional(&state.db).await?
        .ok_or_else(|| ApiError::NotFound("loot artifact not found".into()))?;
    let dev_id: Uuid = row.get("device_id");
    ensure_device_in_operator_org(&state, &claims, dev_id).await?;
    let bucket: String = row.get("bucket");
    let key: String = row.get("object_key");
    let mime: String = row.get::<Option<String>, _>("mime_type").unwrap_or_else(|| "application/octet-stream".into());
    let filename: String = row.get::<Option<String>, _>("filename").unwrap_or_else(|| format!("loot-{}.bin", loot_id));
    let declared_size: i64 = row.get("size_bytes");

    audit::record_event(
        &state.db, &format!("operator:{}", claims.email), "loot.download",
        &format!("loot:{loot_id}"), json!({}),
    ).await?;

    let single_key: String = if let Some(base) = key.strip_suffix("/manifest") {
        let manifest_bytes = s3::get_decrypted_artifact(&state.s3, &bucket, &key, &state.config.master_key).await?;
        let manifest: LootManifest = serde_json::from_slice(&manifest_bytes)
            .map_err(|e| ApiError::Internal(format!("corrupt loot manifest: {e}")))?;
        if let Some(assembled) = manifest.assembled_key {
            assembled
        } else {
            let base = base.to_string();
            let total = manifest.total_chunks;
            let master = state.config.master_key;
            let first = s3::get_decrypted_artifact(&state.s3, &bucket, &format!("{}/0_of_{}", base, total), &master)
                .await.map_err(|_| ApiError::ServiceUnavailable("loot storage unavailable; retry".into()))?;
            let s3c = state.s3.clone();
            let rest = futures_util::StreamExt::then(futures_util::stream::iter(1..total), move |idx| {
                let s3c = s3c.clone();
                let bucket = bucket.clone();
                let chunk_key = format!("{}/{}_of_{}", base, idx, total);
                async move {
                    s3::get_decrypted_artifact(&s3c, &bucket, &chunk_key, &master)
                        .await.map(axum::body::Bytes::from)
                        .map_err(|_| std::io::Error::new(std::io::ErrorKind::Other, "loot chunk unavailable"))
                }
            });
            let head = futures_util::stream::once(async move { Ok::<axum::body::Bytes, std::io::Error>(axum::body::Bytes::from(first)) });
            let stream = futures_util::StreamExt::chain(head, rest);
            let mut builder = axum::response::Response::builder()
                .header(axum::http::header::CONTENT_TYPE, mime)
                .header(axum::http::header::CONTENT_DISPOSITION, format!("attachment; filename=\"{}\"", filename))
                .header(axum::http::header::CONTENT_LENGTH, declared_size.to_string());
            if let Some(sha) = &manifest.sha256 {
                builder = builder.header("X-Loot-Sha256", sha.as_str());
            }
            let resp = builder.body(axum::body::Body::from_stream(stream))
                .map_err(|e| ApiError::Internal(format!("response build error: {e}")))?;
            return Ok(resp);
        }
    } else {
        key.clone()
    };

    let plain = s3::get_decrypted_artifact(&state.s3, &bucket, &single_key, &state.config.master_key).await?;
    let sha = hex::encode(<sha2::Sha256 as sha2::Digest>::digest(&plain));
    let mut resp = axum::response::IntoResponse::into_response((
        [
            (axum::http::header::CONTENT_TYPE, mime.as_str()),
            (axum::http::header::CONTENT_DISPOSITION, &format!("attachment; filename=\"{}\"", filename)[..]),
        ],
        plain,
    ));
    if let Ok(v) = axum::http::HeaderValue::from_str(&sha) {
        resp.headers_mut().insert("X-Loot-Sha256", v);
    }
    Ok(resp)
}

pub async fn decrypt_loot(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Path(loot_id): Path<Uuid>,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::AccessLoot)?;
    check_sliding_window_rate_limit(&state, &format!("op:loot_decrypt:{}", claims.sub), 15, 60).await?;
    let row = sqlx::query(
        "SELECT device_id, bucket, object_key, kind, mime_type, filename FROM loot WHERE id = $1 AND erased_at IS NULL",
    ).bind(loot_id).fetch_optional(&state.db).await?
        .ok_or_else(|| ApiError::NotFound("loot artifact not found".into()))?;
    let dev_id: Uuid = row.get("device_id");
    ensure_device_in_operator_org(&state, &claims, dev_id).await?;
    let bucket: String = row.get("bucket");
    let key: String = row.get("object_key");
    let kind: String = row.get("kind");
    let mime: Option<String> = row.get("mime_type");
    let filename: Option<String> = row.get("filename");

    use base64::{engine::general_purpose::STANDARD as B64, Engine as _};

    if let Some(base) = key.strip_suffix("/manifest") {
        let manifest_bytes = s3::get_decrypted_artifact(&state.s3, &bucket, &key, &state.config.master_key).await?;
        let manifest: LootManifest = serde_json::from_slice(&manifest_bytes)
            .map_err(|e| ApiError::Internal(format!("corrupt loot manifest: {e}")))?;
        if let Some(assembled) = manifest.assembled_key {
            let plain = s3::get_decrypted_artifact(&state.s3, &bucket, &assembled, &state.config.master_key).await?;
            return Ok(Json(json!({
                "id": loot_id, "kind": kind, "mime_type": mime, "filename": filename,
                "data_b64": B64.encode(&plain), "size_bytes": plain.len(), "truncated": false
            })));
        }
        let first = format!("{}/0_of_{}", base, manifest.total_chunks);
        let preview = s3::get_decrypted_artifact(&state.s3, &bucket, &first, &state.config.master_key).await?;
        return Ok(Json(json!({
            "id": loot_id, "kind": kind, "mime_type": mime, "filename": filename,
            "data_b64": B64.encode(&preview), "size_bytes": manifest.size_bytes,
            "chunks": manifest.total_chunks, "truncated": manifest.total_chunks > 1
        })));
    }

    let plain = s3::get_decrypted_artifact(&state.s3, &bucket, &key, &state.config.master_key).await?;
    Ok(Json(json!({
        "id": loot_id, "kind": kind, "mime_type": mime, "filename": filename,
        "data_b64": B64.encode(&plain), "size_bytes": plain.len(), "truncated": false
    })))
}

pub async fn keep_capture(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Path(loot_id): Path<Uuid>,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::AccessLoot)?;
    let dev_id: Option<Uuid> = sqlx::query_scalar(
        "SELECT device_id FROM loot WHERE id = $1 AND erased_at IS NULL AND review_state = 'pending'",
    ).bind(loot_id).fetch_optional(&state.db).await?;
    if let Some(d) = dev_id {
        ensure_device_in_operator_org(&state, &claims, d).await?;
    }
    let res = sqlx::query(
        "UPDATE loot SET review_state = 'kept' WHERE id = $1 AND erased_at IS NULL AND review_state = 'pending'",
    ).bind(loot_id).execute(&state.db).await?;
    let _ = audit::record_event(
        &state.db, &format!("operator:{}", claims.email), "loot.keep",
        &format!("loot:{loot_id}"), json!({ "rows": res.rows_affected() }),
    ).await;
    Ok(Json(json!({ "ok": true, "kept": loot_id })))
}

pub async fn discard_capture(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Path(loot_id): Path<Uuid>,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::AccessLoot)?;
    let row = sqlx::query(
        "SELECT device_id, bucket, object_key FROM loot WHERE id = $1 AND erased_at IS NULL AND review_state = 'pending'",
    ).bind(loot_id).fetch_optional(&state.db).await?
        .ok_or_else(|| ApiError::NotFound("pending capture not found".into()))?;
    let dev_id: Uuid = row.get("device_id");
    ensure_device_in_operator_org(&state, &claims, dev_id).await?;
    let bucket: String = row.get("bucket");
    let key: String = row.get("object_key");
    if let Some(base) = key.strip_suffix("/manifest") {
        if let Ok(bytes) = s3::get_decrypted_artifact(&state.s3, &bucket, &key, &state.config.master_key).await {
            if let Ok(m) = serde_json::from_slice::<serde_json::Value>(&bytes) {
                if let Some(total) = m.get("total_chunks").and_then(|v| v.as_u64()) {
                    for idx in 0..total {
                        let _ = s3::delete_object(&state.s3, &bucket, &format!("{}/{}_of_{}", base, idx, total)).await;
                    }
                }
                if let Some(assembled) = m.get("assembled_key").and_then(|v| v.as_str()) {
                    let _ = s3::delete_object(&state.s3, &bucket, assembled).await;
                }
            }
        }
        let _ = s3::delete_object(&state.s3, &bucket, &key).await;
    } else {
        let _ = s3::delete_object(&state.s3, &bucket, &key).await;
    }
    sqlx::query("DELETE FROM loot WHERE id = $1").bind(loot_id).execute(&state.db).await?;
    let _ = audit::record_event(
        &state.db, &format!("operator:{}", claims.email), "loot.discard",
        &format!("loot:{loot_id}"), json!({}),
    ).await;
    Ok(Json(json!({ "ok": true, "discarded": loot_id })))
}

pub async fn erase_device_data(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Path(device_id): Path<Uuid>,
    Json(body): Json<serde_json::Value>,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::ManageDevices)?;
    require_verified_role(&claims, Permission::DestructiveCommands)?;
    ensure_device_in_operator_org(&state, &claims, device_id).await?;
    let reason = body.get("reason").and_then(|v| v.as_str())
        .unwrap_or("erasure_request").to_string();

    sqlx::query(
        "UPDATE devices SET label = 'erased', erased_at = NOW(), erase_reason = $2, status = 'revoked' WHERE id = $1",
    ).bind(device_id).bind(&reason).execute(&state.db).await?;

    sqlx::query("UPDATE loot SET erased_at = NOW() WHERE device_id = $1 AND erased_at IS NULL")
        .bind(device_id).execute(&state.db).await?;

    sqlx::query(
        "INSERT INTO erasure_requests (subject_type, subject_id, requested_by, reason) VALUES ('device', $1, $2, $3)",
    ).bind(device_id.to_string()).bind(format!("operator:{}", claims.email)).bind(&reason)
        .execute(&state.db).await?;

    let _ = audit::record_event(
        &state.db, &format!("operator:{}", claims.email), "device.erase",
        &format!("device:{device_id}"), json!({ "reason": reason }),
    ).await;

    let cert = json!({
        "type": "deletion_certificate",
        "device_id": device_id,
        "operator": claims.email,
        "reason": reason,
        "issued_at": chrono::Utc::now().to_rfc3339(),
        "note": "Soft-erase applied; audit hash chain retained. Loot marked erased_at.",
    });
    Ok(Json(json!({ "ok": true, "device_id": device_id, "status": "erased", "deletion_certificate": cert })))
}

pub async fn export_audit_bundle(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::ReadAudit)?;
    let rows = sqlx::query(
        r#"SELECT seq, prev_hash, actor, action, resource, entry_hash, created_at::text AS created_at
           FROM audit_log ORDER BY seq ASC LIMIT 50000"#,
    ).fetch_all(&state.db).await?;

    let mut entries = Vec::new();
    let mut hasher = <sha2::Sha256 as sha2::Digest>::new();
    for r in &rows {
        let seq: i64 = sqlx::Row::get(r, "seq");
        let entry_hash: String = sqlx::Row::get(r, "entry_hash");
        sha2::Digest::update(&mut hasher, entry_hash.as_bytes());
        entries.push(json!({
            "seq": seq,
            "prev_hash": sqlx::Row::get::<String, _>(r, "prev_hash"),
            "actor": sqlx::Row::get::<String, _>(r, "actor"),
            "action": sqlx::Row::get::<String, _>(r, "action"),
            "resource": sqlx::Row::get::<String, _>(r, "resource"),
            "entry_hash": entry_hash,
            "created_at": sqlx::Row::get::<String, _>(r, "created_at"),
        }));
    }
    let bundle_hash = hex::encode(sha2::Digest::finalize(hasher));
    let exported_at = chrono::Utc::now().to_rfc3339();
    let _ = audit::record_event(
        &state.db, &format!("operator:{}", claims.email), "audit.export",
        "audit:bundle", json!({ "count": entries.len(), "bundle_hash": bundle_hash }),
    ).await;
    Ok(Json(json!({
        "exported_at": exported_at, "entry_count": entries.len(),
        "bundle_hash": bundle_hash, "entries": entries,
    })))
}

#[derive(Deserialize)]
pub struct ApkBuildBody {
    pub server_url: String,
    #[serde(default = "default_apk_app_name")]
    pub app_name: String,
    #[serde(default)]
    pub application_id: Option<String>,
    #[serde(default)]
    pub cert_sha256: Option<String>,
    #[serde(default = "default_apk_version_name")]
    pub version_name: String,
    #[serde(default = "default_apk_version_code")]
    pub version_code: i32,
    #[serde(default = "default_apk_build_type")]
    pub build_type: String,
}

fn default_apk_app_name() -> String { "System Service".into() }
fn default_apk_version_name() -> String { "1.0.0".into() }
fn default_apk_version_code() -> i32 { 1 }
fn default_apk_build_type() -> String { "debug".into() }

pub async fn start_apk_build(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Json(body): Json<ApkBuildBody>,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::DispatchTasks)?;
    let req = crate::apk::ApkBuildRequest {
        server_url: body.server_url,
        app_name: body.app_name,
        application_id: body.application_id,
        cert_sha256: body.cert_sha256,
        version_name: body.version_name,
        version_code: body.version_code,
        build_type: body.build_type,
    };
    let job = crate::apk::enqueue_build(&state.apk_builds, req, claims.email.clone()).await?;
    let _ = audit::record_event(
        &state.db, &format!("operator:{}", claims.email), "apk.build.start",
        &format!("apk_build:{}", job.id),
        json!({ "server_url": job.request.server_url, "build_type": job.request.build_type, "application_id": job.request.application_id }),
    ).await;
    Ok(Json(serde_json::to_value(job).unwrap_or(json!({}))))
}

pub async fn list_apk_builds(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::DispatchTasks)?;
    let jobs = state.apk_builds.list().await;
    Ok(Json(json!({ "builds": jobs })))
}

pub async fn get_apk_build(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Path(id): Path<Uuid>,
) -> AppResult<Json<serde_json::Value>> {
    require_verified_role(&claims, Permission::DispatchTasks)?;
    let job = state.apk_builds.get(id).await
        .ok_or_else(|| ApiError::NotFound("build not found".into()))?;
    Ok(Json(serde_json::to_value(job).unwrap_or(json!({}))))
}

pub async fn download_apk_build(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Path(id): Path<Uuid>,
) -> AppResult<axum::response::Response> {
    use axum::body::Body;
    use axum::http::{header, StatusCode};
    use axum::response::IntoResponse;
    use tokio_util::io::ReaderStream;

    require_verified_role(&claims, Permission::DispatchTasks)?;
    let job = state
        .apk_builds
        .get(id)
        .await
        .ok_or_else(|| ApiError::NotFound("build not found".into()))?;
    let path = crate::apk::resolve_download_path(&job)?;
    let meta = tokio::fs::metadata(&path)
        .await
        .map_err(|e| ApiError::Internal(format!("stat apk: {e}")))?;
    let file = tokio::fs::File::open(&path)
        .await
        .map_err(|e| ApiError::Internal(format!("open apk: {e}")))?;
    let stream = ReaderStream::new(file);
    let body = Body::from_stream(stream);
    let raw_filename = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("agent.apk");
    let safe_filename: String = raw_filename
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
        .collect();
    let filename = if safe_filename.is_empty() {
        "agent.apk"
    } else {
        safe_filename.as_str()
    };
    let mut res = body.into_response();
    *res.status_mut() = StatusCode::OK;
    res.headers_mut().insert(
        header::CONTENT_TYPE,
        header::HeaderValue::from_static("application/vnd.android.package-archive"),
    );
    res.headers_mut().insert(
        header::CONTENT_LENGTH,
        header::HeaderValue::from_str(&meta.len().to_string())
            .unwrap_or_else(|_| header::HeaderValue::from_static("0")),
    );
    res.headers_mut().insert(
        header::CONTENT_DISPOSITION,
        header::HeaderValue::from_str(&format!("attachment; filename=\"{filename}\""))
            .unwrap_or_else(|_| header::HeaderValue::from_static("attachment; filename=\"agent.apk\"")),
    );
    res.headers_mut().insert(
        header::CACHE_CONTROL,
        header::HeaderValue::from_static("no-store"),
    );
    Ok(res)
}

async fn authorized_mdm_org(
    state: &AppState,
    claims: &Claims,
    requested_org: Option<&str>,
) -> AppResult<String> {
    let operator_id = Uuid::parse_str(&claims.sub)
        .map_err(|_| ApiError::Unauthorized("invalid operator subject".into()))?;
    let org_key = requested_org.unwrap_or("default");
    let org_id: Uuid = if let Ok(id) = Uuid::parse_str(org_key) {
        id
    } else {
        sqlx::query_scalar("SELECT id FROM organizations WHERE slug = $1 AND active = TRUE")
            .bind(org_key).fetch_optional(&state.db).await?
            .ok_or_else(|| ApiError::NotFound("organization not found".into()))?
    };
    let member = sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS(SELECT 1 FROM operator_org_memberships m JOIN organizations o ON o.id=m.org_id WHERE m.operator_id=$1 AND m.org_id=$2 AND o.active=TRUE)"
    ).bind(operator_id).bind(org_id).fetch_one(&state.db).await?;
    if !member {
        let is_admin = Role::from_str(&claims.role)
            .map(|r| r == Role::Admin).unwrap_or(false);
        let is_default_org = org_key == "default"
            || sqlx::query_scalar::<_, bool>(
                "SELECT EXISTS(SELECT 1 FROM organizations WHERE id = $1 AND slug = 'default' AND active = TRUE)",
            ).bind(org_id).fetch_one(&state.db).await.unwrap_or(false);
        if is_admin && is_default_org {
            if let Err(e) = sqlx::query(
                "INSERT INTO operator_org_memberships (operator_id, org_id, role) \
                 VALUES ($1, $2, $3) ON CONFLICT (operator_id, org_id) DO NOTHING",
            ).bind(operator_id).bind(org_id).bind(&claims.role).execute(&state.db).await {
                tracing::warn!(operator = %operator_id, "admin default-org bootstrap failed: {e}");
            }
            return Ok(org_id.to_string());
        }
        return Err(ApiError::Forbidden("operator is not a member of this organization".into()));
    }
    Ok(org_id.to_string())
}

#[derive(Debug, Deserialize)]
pub struct CreatePolicyRequest {
    pub name: String,
    pub policy_type: String,
    pub body: serde_json::Value,
    pub org_id: Option<String>,
    pub signature_hex: Option<String>,
}

pub async fn mdm_create_policy(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Json(req): Json<CreatePolicyRequest>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let role = Role::from_str(&claims.role)?;
    check_permission(&role, Permission::ManageDevices)?;
    let org = authorized_mdm_org(&state, &claims, req.org_id.as_deref()).await?;
    let out = crate::mdm::policy::create_policy(
        &state.db, &org, &req.name, &req.policy_type, req.body,
        &claims.email, req.signature_hex.as_deref(),
    ).await?;
    Ok(Json(out))
}

pub async fn mdm_get_policy(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    axum::extract::Query(q): axum::extract::Query<std::collections::HashMap<String, String>>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let role = Role::from_str(&claims.role)?;
    check_permission(&role, Permission::ReadAudit)?;
    let org = authorized_mdm_org(&state, &claims, q.get("org_id").map(|s| s.as_str())).await?;
    let name = q.get("name").ok_or_else(|| ApiError::BadRequest("name required".into()))?;
    let out = crate::mdm::policy::get_active_policy(&state.db, &org, name).await?;
    Ok(Json(out))
}

#[derive(Debug, Deserialize)]
pub struct AssignPolicyRequest {
    pub device_id: Uuid,
    pub org_id: Option<String>,
}

pub async fn mdm_assign_policy(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Path(policy_id): Path<Uuid>,
    Json(req): Json<AssignPolicyRequest>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let role = Role::from_str(&claims.role)?;
    check_permission(&role, Permission::ManageDevices)?;
    let org = authorized_mdm_org(&state, &claims, req.org_id.as_deref()).await?;
    let policy_org: Option<String> = sqlx::query_scalar("SELECT org_id FROM mdm_policies WHERE id=$1 AND active=TRUE")
        .bind(policy_id).fetch_optional(&state.db).await?;
    if policy_org.as_deref() != Some(org.as_str()) {
        return Err(ApiError::NotFound("active policy not found in organization".into()));
    }
    let device_org: Option<Option<Uuid>> = sqlx::query_scalar("SELECT org_id FROM devices WHERE id=$1 AND status <> 'revoked'")
        .bind(req.device_id).fetch_optional(&state.db).await?;
    if device_org.flatten().map(|id| id.to_string()).as_deref() != Some(org.as_str()) {
        return Err(ApiError::NotFound("active device not found in organization".into()));
    }

    let policy_name: String = sqlx::query_scalar(
        "SELECT name FROM mdm_policies WHERE id=$1 AND org_id=$2 AND active=TRUE"
    ).bind(policy_id).bind(&org).fetch_optional(&state.db).await?
        .ok_or_else(|| ApiError::NotFound("active policy not found in organization".into()))?;
    let verified_policy = crate::mdm::policy::get_active_policy(&state.db, &org, &policy_name).await?;
    let expected_policy_id = policy_id.to_string();
    if verified_policy.get("id").and_then(|v| v.as_str()) != Some(expected_policy_id.as_str()) {
        return Err(ApiError::Conflict("policy version changed during assignment; retry with the active version".into()));
    }
    let version = verified_policy.get("version").and_then(|v| v.as_i64())
        .ok_or_else(|| ApiError::Internal("verified policy missing version".into()))?;
    let canonical_body = verified_policy.get("canonical_body").and_then(|v| v.as_str())
        .ok_or_else(|| ApiError::Internal("verified policy missing canonical body".into()))?;
    let body_sha256 = verified_policy.get("body_sha256").and_then(|v| v.as_str())
        .ok_or_else(|| ApiError::Internal("verified policy missing checksum".into()))?;
    let signature_hex = verified_policy.get("signature_hex").and_then(|v| v.as_str());
    let out = crate::mdm::policy::assign_policy(&state.db, policy_id, Some(req.device_id), None, &claims.email).await?;
    let assignment_id = out.get("assignment_id").and_then(|v| v.as_str())
        .and_then(|v| Uuid::parse_str(v).ok())
        .ok_or_else(|| ApiError::Internal("policy assignment did not return an assignment id".into()))?;
    let payload = json!({
        "assignment_id": assignment_id,
        "policy_id": policy_id,
        "policy_name": policy_name,
        "org_id": org,
        "version": version,
        "canonical_body": canonical_body,
        "body_sha256": body_sha256,
        "signature_hex": signature_hex,
    });
    let task_id = Uuid::new_v4();
    let idempotency_key = format!("mdm-policy-{assignment_id}-{version}");
    let task = sqlx::query(
        r#"INSERT INTO tasks (id, device_id, capability, priority, payload_json, idempotency_key, state)
           VALUES ($1, $2, 'mdm_policy_apply', 8, $3, $4, 'queued')
           ON CONFLICT (device_id, idempotency_key) DO UPDATE SET updated_at = NOW()
           RETURNING id, state"#,
    ).bind(task_id).bind(req.device_id).bind(&payload).bind(&idempotency_key)
        .fetch_one(&state.db).await?;
    let persisted_task_id: Uuid = task.get("id");
    let task_state: String = task.get("state");
    if persisted_task_id == task_id {
        if let Err(error) = device_relay::push_task(&state, req.device_id, persisted_task_id, "mdm_policy_apply", 8, payload.clone()).await {
            tracing::warn!(task = %persisted_task_id, device = %req.device_id, "live MDM task push failed; device polling will retrieve it: {error}");
        }
        let subject = priority::nats_subject_for_device(req.device_id, 8);
        let _ = state.nats.publish(
            subject,
            serde_json::to_vec(&json!({ "task_id": persisted_task_id, "capability": "mdm_policy_apply" }))?.into(),
        ).await;
    }
    Ok(Json(json!({
        "ok": true, "assignment_id": assignment_id,
        "task_id": persisted_task_id, "task_state": task_state, "capability": "mdm_policy_apply"
    })))
}

pub async fn mdm_list_incidents(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
) -> Result<Json<serde_json::Value>, ApiError> {
    let role = Role::from_str(&claims.role)?;
    if role != Role::Admin {
        return Err(ApiError::Forbidden("global incident feed is restricted to administrators".into()));
    }
    let out = crate::mdm::incidents::list_open_incidents(&state.db, 50).await?;
    Ok(Json(out))
}

pub async fn mdm_verify_audit(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
) -> Result<Json<serde_json::Value>, ApiError> {
    let role = Role::from_str(&claims.role)?;
    if role != Role::Admin {
        return Err(ApiError::Forbidden("global audit incident verification is restricted to administrators".into()));
    }
    let out = crate::mdm::incidents::verify_audit_or_incident(&state.db).await?;
    Ok(Json(out))
}

#[derive(Debug, Deserialize)]
pub struct ApprovalRequestBody {
    pub action: String,
    pub resource: String,
    pub payload: Option<serde_json::Value>,
    pub required_approvals: Option<i32>,
    pub ttl_minutes: Option<i64>,
}

pub async fn approval_request(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Json(req): Json<ApprovalRequestBody>,
) -> Result<Json<serde_json::Value>, ApiError> {
    require_verified_role(&claims, Permission::DispatchTasks)?;
    let out = crate::approval::request_approval(
        &state.db, None, &req.action, &req.resource,
        req.payload.unwrap_or(json!({})), &claims.email,
        req.required_approvals.unwrap_or(1), req.ttl_minutes.unwrap_or(60),
    ).await?;
    Ok(Json(out))
}

#[derive(Debug, Deserialize)]
pub struct ApprovalDecideBody {
    pub approve: bool,
    pub note: Option<String>,
}

pub async fn approval_decide(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    axum::extract::Path(id): axum::extract::Path<Uuid>,
    Json(req): Json<ApprovalDecideBody>,
) -> Result<Json<serde_json::Value>, ApiError> {
    require_verified_role(&claims, Permission::DispatchTasks)?;
    let out = crate::approval::decide(&state.db, id, &claims.email, req.approve, req.note.as_deref()).await?;
    Ok(Json(out))
}

pub async fn approval_list(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
) -> Result<Json<serde_json::Value>, ApiError> {
    require_verified_role(&claims, Permission::DispatchTasks)?;
    Ok(Json(crate::approval::list_pending(&state.db, 50).await?))
}

#[derive(Debug, Deserialize)]
pub struct GeofenceCreateBody {
    pub name: String,
    pub lat: f64,
    pub lon: f64,
    pub radius_m: f64,
    pub on_exit_action: Option<String>,
}

pub async fn geofence_create(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Json(req): Json<GeofenceCreateBody>,
) -> Result<Json<serde_json::Value>, ApiError> {
    require_verified_role(&claims, Permission::ManageDevices)?;
    Ok(Json(crate::geofence::create_geofence(
        &state.db, None, &req.name, req.lat, req.lon, req.radius_m,
        req.on_exit_action.as_deref().unwrap_or("alert"), &claims.email,
    ).await?))
}

pub async fn geofence_list(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
) -> Result<Json<serde_json::Value>, ApiError> {
    require_verified_role(&claims, Permission::ManageDevices)?;
    Ok(Json(crate::geofence::list_geofences(&state.db, 100).await?))
}

#[derive(Debug, Deserialize)]
pub struct GeofenceBindBody {
    pub device_id: Uuid,
}

pub async fn geofence_bind(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    axum::extract::Path(id): axum::extract::Path<Uuid>,
    Json(req): Json<GeofenceBindBody>,
) -> Result<Json<serde_json::Value>, ApiError> {
    require_verified_role(&claims, Permission::ManageDevices)?;
    ensure_device_in_operator_org(&state, &claims, req.device_id).await?;
    Ok(Json(crate::geofence::bind_device(&state.db, id, req.device_id).await?))
}

#[derive(Debug, Deserialize)]
pub struct GeofenceEvalBody {
    pub device_id: Uuid,
    pub lat: f64,
    pub lon: f64,
}

pub async fn geofence_evaluate(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Json(req): Json<GeofenceEvalBody>,
) -> Result<Json<serde_json::Value>, ApiError> {
    require_verified_role(&claims, Permission::ManageDevices)?;
    ensure_device_in_operator_org(&state, &claims, req.device_id).await?;
    Ok(Json(crate::geofence::evaluate_position(&state.db, req.device_id, req.lat, req.lon).await?))
}

pub async fn tenant_list(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
) -> Result<Json<serde_json::Value>, ApiError> {
    require_verified_role(&claims, Permission::ReadAudit)?;
    let list_val = crate::tenant::list_orgs(&state.db).await?;
    let role = Role::from_str(&claims.role)?;
    if role == Role::Admin || role == Role::BreakGlass {
        return Ok(Json(list_val));
    }
    let orgs = operator_member_orgs(&state, &claims).await?;
    if let Some(arr) = list_val.get("organizations").and_then(|v| v.as_array()) {
        let filtered: Vec<_> = arr
            .iter()
            .filter(|item| {
                item.get("id")
                    .and_then(|v| v.as_str())
                    .and_then(|s| Uuid::parse_str(s).ok())
                    .is_some_and(|id| orgs.contains(&id))
            })
            .cloned()
            .collect();
        return Ok(Json(json!({ "organizations": filtered })));
    }
    Ok(Json(list_val))
}

#[derive(Debug, Deserialize)]
pub struct TenantCreateBody {
    pub slug: String,
    pub name: String,
}

pub async fn tenant_create(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Json(req): Json<TenantCreateBody>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let role = Role::from_str(&claims.role)?;
    check_permission(&role, Permission::ManageOperators)?;
    let created = crate::tenant::create_org(&state.db, &req.slug, &req.name, &claims.email).await?;
    let org_id = created.get("id").and_then(|v| v.as_str())
        .ok_or_else(|| ApiError::Internal("organization creation did not return an id".into()))?
        .parse::<Uuid>()
        .map_err(|_| ApiError::Internal("organization creation returned an invalid id".into()))?;
    let operator_id = Uuid::parse_str(&claims.sub)
        .map_err(|_| ApiError::Unauthorized("invalid operator subject".into()))?;
    crate::tenant::ensure_membership(&state.db, operator_id, org_id, role.as_str()).await?;
    Ok(Json(created))
}

#[derive(Debug, Deserialize)]
pub struct EmmConfigBody {
    pub org_id: Uuid,
    pub enterprise_id: String,
}

pub async fn emm_config(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Json(req): Json<EmmConfigBody>,
) -> Result<Json<serde_json::Value>, ApiError> {
    require_verified_role(&claims, Permission::ManageDevices)?;
    let _ = authorized_mdm_org(&state, &claims, Some(&req.org_id.to_string())).await?;
    Ok(Json(crate::emm::upsert_emm_config(&state.db, req.org_id, &req.enterprise_id, None, &claims.email).await?))
}

pub async fn emm_status(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    axum::extract::Query(q): axum::extract::Query<std::collections::HashMap<String, String>>,
) -> Result<Json<serde_json::Value>, ApiError> {
    require_verified_role(&claims, Permission::ReadAudit)?;
    let org_str = q.get("org_id").ok_or_else(|| ApiError::BadRequest("org_id required".into()))?;
    let org = Uuid::parse_str(org_str).map_err(|_| ApiError::BadRequest("org_id required".into()))?;
    let _ = authorized_mdm_org(&state, &claims, Some(org_str)).await?;
    Ok(Json(crate::emm::get_emm_status(&state.db, org).await?))
}

pub async fn emm_enrollment_plan(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    axum::extract::Query(q): axum::extract::Query<std::collections::HashMap<String, String>>,
) -> Result<Json<serde_json::Value>, ApiError> {
    require_verified_role(&claims, Permission::ManageDevices)?;
    let org_str = q.get("org_id").ok_or_else(|| ApiError::BadRequest("org_id required".into()))?;
    let org = Uuid::parse_str(org_str).map_err(|_| ApiError::BadRequest("org_id required".into()))?;
    let _ = authorized_mdm_org(&state, &claims, Some(org_str)).await?;
    Ok(Json(crate::emm::plan_enrollment_token(&state.db, org, &claims.email).await?))
}

#[derive(Debug, Deserialize)]
pub struct ZeroTouchConfigBody {
    pub org_id: Uuid,
    pub customer_id: String,
}

pub async fn zerotouch_config(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    Json(req): Json<ZeroTouchConfigBody>,
) -> Result<Json<serde_json::Value>, ApiError> {
    require_verified_role(&claims, Permission::ManageDevices)?;
    let _ = authorized_mdm_org(&state, &claims, Some(&req.org_id.to_string())).await?;
    Ok(Json(crate::zerotouch::upsert_config(&state.db, req.org_id, &req.customer_id, None, &claims.email).await?))
}

pub async fn zerotouch_status(
    State(state): State<Arc<AppState>>,
    AuthenticatedOperator(claims): AuthenticatedOperator,
    axum::extract::Query(q): axum::extract::Query<std::collections::HashMap<String, String>>,
) -> Result<Json<serde_json::Value>, ApiError> {
    require_verified_role(&claims, Permission::ReadAudit)?;
    let org_str = q.get("org_id").ok_or_else(|| ApiError::BadRequest("org_id required".into()))?;
    let org = Uuid::parse_str(org_str).map_err(|_| ApiError::BadRequest("org_id required".into()))?;
    let _ = authorized_mdm_org(&state, &claims, Some(org_str)).await?;
    Ok(Json(crate::zerotouch::status(&state.db, org).await?))
}
