use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::{Algorithm, Argon2, Params, Version};
use axum::extract::State;
use axum::http::HeaderMap;
use axum::Json;
use rand::rngs::OsRng;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest, Sha256};
use sqlx::Row;
use std::sync::Arc;
use uuid::Uuid;

use crate::audit;
use crate::auth::mfa;
use crate::auth::rbac::{check_permission, Permission, Role};
use crate::auth::session::{
    is_jwt_revoked, issue_jwt, register_session, revoke_all_sessions, revoke_jwt, verify_jwt, Claims,
};
use crate::error::{ApiError, AppResult};
use crate::gateway::rate_limit::check_sliding_window_rate_limit;
use crate::state::AppState;

#[derive(Deserialize)]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
}

#[derive(Serialize)]
pub struct LoginResponse {
    pub token: String,
    pub role: String,
    #[serde(rename = "mfa_required")]
    pub requires_mfa: bool,
}

#[derive(Deserialize)]
pub struct MfaVerifyRequest {
    pub code: String,
    #[serde(default)]
    pub challenge_token: Option<String>,
}

const MFA_CHALLENGE_TTL_SEC: u64 = 300;

#[derive(Deserialize)]
pub struct CreateOperatorRequest {
    pub email: String,
    pub password: String,
    pub role: Option<String>,
}

fn argon2_hasher() -> AppResult<Argon2<'static>> {
    let params = Params::new(19_456, 2, 1, None)
        .map_err(|e| ApiError::Internal(format!("argon2 params invalid: {e}")))?;
    Ok(Argon2::new(Algorithm::Argon2id, Version::V0x13, params))
}

pub fn hash_password(password: &str) -> AppResult<String> {
    let salt = SaltString::generate(&mut OsRng);
    argon2_hasher()?
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| ApiError::Internal(format!("password hash failed: {e}")))
}

fn verify_password_hash(password: &str, stored_hash: &str) -> (bool, bool) {
    if stored_hash.starts_with("$argon2") {
        let Ok(parsed) = PasswordHash::new(stored_hash) else {
            return (false, false);
        };
        let ok = Argon2::default()
            .verify_password(password.as_bytes(), &parsed)
            .is_ok();
        return (ok, false);
    }
    let parts: Vec<&str> = stored_hash.split('$').collect();
    if parts.len() != 3 || parts[0] != "sha256" {
        return (false, false);
    }
    let Ok(salt) = hex::decode(parts[1]) else {
        return (false, false);
    };
    let mut hasher = Sha256::new();
    hasher.update(&salt);
    hasher.update(password.as_bytes());
    let computed = hex::encode(hasher.finalize());
    (computed == parts[2], true)
}

fn extract_bearer(headers: &HeaderMap) -> AppResult<String> {
    let auth_val = headers
        .get(axum::http::header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| ApiError::Unauthorized("missing authorization header".into()))?;
    let token = auth_val
        .strip_prefix("Bearer ")
        .ok_or_else(|| ApiError::Unauthorized("invalid bearer token format".into()))?;
    Ok(token.trim().to_string())
}

async fn issue_tracked_token(
    state: &AppState,
    op_id: Uuid,
    email: &str,
    role: &str,
    mfa_verified: bool,
    ttl_seconds: u64,
) -> AppResult<String> {
    let token = issue_jwt(
        &state.config.jwt_signing_key,
        op_id,
        email,
        role,
        mfa_verified,
        ttl_seconds,
    )?;
    let claims = verify_jwt(&state.config.jwt_signing_key, &token)?;
    let mut redis_conn = state.redis.clone();
    register_session(&mut redis_conn, &op_id.to_string(), &claims.jti, ttl_seconds).await?;
    Ok(token)
}

pub async fn login(
    State(state): State<Arc<AppState>>,
    Json(req): Json<LoginRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let throttle_key = format!("login:{}", req.email.trim().to_lowercase());
    check_sliding_window_rate_limit(&state, &throttle_key, 10, 60).await?;

    let row = sqlx::query(
        "SELECT id, email, role, password_hash, mfa_enabled, active FROM operators WHERE LOWER(email) = LOWER($1)",
    )
    .bind(req.email.trim())
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| ApiError::Unauthorized("invalid credentials".into()))?;

    let active: bool = row.get("active");
    if !active {
        return Err(ApiError::Forbidden("operator account disabled".into()));
    }

    let op_id: Uuid = row.get("id");
    let email: String = row.get("email");
    let role_str: String = row.get("role");
    let pw_hash: String = row.get("password_hash");
    let mfa_enabled: bool = row.get("mfa_enabled");

    let (pw_ok, legacy_hash) = verify_password_hash(&req.password, &pw_hash);
    if !pw_ok {
        let _ = sqlx::query("UPDATE operators SET failed_attempts = failed_attempts + 1 WHERE id = $1")
            .bind(op_id)
            .execute(&state.db)
            .await;
        return Err(ApiError::Unauthorized("invalid credentials".into()));
    }

    let _ = sqlx::query("UPDATE operators SET failed_attempts = 0, last_login_at = NOW() WHERE id = $1")
        .bind(op_id)
        .execute(&state.db)
        .await;

    if legacy_hash {
        if let Ok(upgraded) = hash_password(&req.password) {
            let _ = sqlx::query("UPDATE operators SET password_hash = $2 WHERE id = $1")
                .bind(op_id)
                .bind(&upgraded)
                .execute(&state.db)
                .await;
        }
    }

    let token = issue_tracked_token(
        &state,
        op_id,
        &email,
        &role_str,
        false,
        if mfa_enabled {
            MFA_CHALLENGE_TTL_SEC
        } else {
            state.config.jwt_ttl_sec
        },
    )
    .await?;

    let _ = audit::record_event(
        &state.db,
        &format!("operator:{email}"),
        "auth.login",
        &format!("operator:{op_id}"),
        json!({ "mfa_required": mfa_enabled }),
    )
    .await;

    let operator = json!({ "id": op_id, "email": email, "role": role_str });
    if mfa_enabled {
        return Ok(Json(json!({
            "token": "",
            "role": role_str,
            "mfa_required": true,
            "challenge_token": token,
            "operator": operator
        })));
    }
    Ok(Json(json!({
        "token": token,
        "role": role_str,
        "mfa_required": false,
        "password_change_recommended": legacy_hash,
        "operator": operator
    })))
}

pub async fn verify_mfa(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(req): Json<MfaVerifyRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let token = match req.challenge_token.as_deref() {
        Some(t) => t.to_string(),
        None => extract_bearer(&headers)?,
    };
    let claims = verify_jwt(&state.config.jwt_signing_key, &token)?;
    if req.challenge_token.is_some() && claims.mfa {
        return Err(ApiError::Unauthorized("not an mfa challenge".into()));
    }
    let mut redis_conn = state.redis.clone();
    if is_jwt_revoked(&mut redis_conn, &claims.jti).await? {
        return Err(ApiError::Unauthorized(
            "challenge token has been used or revoked".into(),
        ));
    }
    let op_id: Uuid = claims
        .sub
        .parse()
        .map_err(|_| ApiError::Unauthorized("invalid subject uuid".into()))?;
    check_sliding_window_rate_limit(&state, &format!("mfa:{op_id}"), 10, 60).await?;

    let row = sqlx::query("SELECT email, role, mfa_secret_hex FROM operators WHERE id = $1")
        .bind(op_id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| ApiError::NotFound("operator not found".into()))?;

    let email: String = row.get("email");
    let role_str: String = row.get("role");
    let secret_str: Option<String> = row.get("mfa_secret_hex");
    let secret_bytes = secret_str
        .and_then(|s| hex::decode(s).ok())
        .filter(|b| !b.is_empty())
        .ok_or_else(|| ApiError::Unauthorized("mfa is not configured for this operator".into()))?;

    let Some(step) = mfa::matched_totp_step(&secret_bytes, &req.code) else {
        return Err(ApiError::Unauthorized("invalid mfa code".into()));
    };
    let claimed =
        sqlx::query("UPDATE operators SET mfa_last_step = $1 WHERE id = $2 AND mfa_last_step < $1")
            .bind(step)
            .bind(op_id)
            .execute(&state.db)
            .await?
            .rows_affected();
    if claimed == 0 {
        return Err(ApiError::Unauthorized("invalid mfa code".into()));
    }
    if req.challenge_token.is_some() {
        revoke_jwt(&mut redis_conn, &claims.jti, MFA_CHALLENGE_TTL_SEC).await?;
    }

    let verified_token = issue_tracked_token(
        &state,
        op_id,
        &email,
        &role_str,
        true,
        state.config.jwt_ttl_sec,
    )
    .await?;

    Ok(Json(json!({
        "ok": true,
        "token": verified_token,
        "role": role_str,
        "operator": { "id": op_id, "email": email, "role": role_str }
    })))
}

#[derive(serde::Deserialize)]
pub struct ChangePasswordRequest {
    pub current_password: String,
    pub new_password: String,
}

pub async fn change_password(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(req): Json<ChangePasswordRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let token = extract_bearer(&headers)?;
    let claims = verify_jwt(&state.config.jwt_signing_key, &token)?;
    let mut redis_conn = state.redis.clone();
    if is_jwt_revoked(&mut redis_conn, &claims.jti).await? {
        return Err(ApiError::Unauthorized("session has been revoked".into()));
    }
    if req.new_password.len() < 12 {
        return Err(ApiError::BadRequest(
            "new password must be at least 12 characters".into(),
        ));
    }
    if req.new_password.len() > 1024 {
        return Err(ApiError::BadRequest("new password is too long".into()));
    }
    let operator_id = claims.sub.to_string();
    let row = sqlx::query("SELECT password_hash FROM operators WHERE id::text = $1")
        .bind(&operator_id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| ApiError::NotFound("operator not found".into()))?;
    let stored: String = row.get("password_hash");
    let (current_ok, _) = verify_password_hash(&req.current_password, &stored);
    if !current_ok {
        return Err(ApiError::Unauthorized(
            "current password is incorrect".into(),
        ));
    }
    let new_hash = hash_password(&req.new_password)?;
    sqlx::query("UPDATE operators SET password_hash = $1 WHERE id::text = $2")
        .bind(&new_hash)
        .bind(&operator_id)
        .execute(&state.db)
        .await?;
    revoke_all_sessions(&mut redis_conn, &operator_id, state.config.jwt_ttl_sec).await?;
    revoke_jwt(&mut redis_conn, &claims.jti, state.config.jwt_ttl_sec).await?;
    Ok(Json(json!({ "ok": true })))
}

pub async fn regenerate_mfa(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> AppResult<Json<serde_json::Value>> {
    let token = extract_bearer(&headers)?;
    let claims = verify_jwt(&state.config.jwt_signing_key, &token)?;
    let mut redis_conn = state.redis.clone();
    if is_jwt_revoked(&mut redis_conn, &claims.jti).await? {
        return Err(ApiError::Unauthorized("session has been revoked".into()));
    }
    let operator_id = claims.sub.to_string();
    let enabled: bool = sqlx::query_scalar("SELECT mfa_enabled FROM operators WHERE id::text = $1")
        .bind(&operator_id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| ApiError::NotFound("operator not found".into()))?;
    if enabled && !claims.mfa {
        return Err(ApiError::Forbidden(
            "mfa verification required to regenerate mfa".into(),
        ));
    }

    let mut secret = [0u8; 20];
    rand::RngCore::fill_bytes(&mut rand::rngs::OsRng, &mut secret);
    let secret_hex = hex::encode(secret);
    let secret_b32 = mfa::base32_no_pad(&secret);
    let label = claims.email.replace(' ', "%20");

    let updated =
        sqlx::query("UPDATE operators SET mfa_pending_secret = $1 WHERE id::text = $2 RETURNING id")
            .bind(&secret_hex)
            .bind(&operator_id)
            .fetch_optional(&state.db)
            .await?;
    if updated.is_none() {
        return Err(ApiError::NotFound("operator not found".into()));
    }
    Ok(Json(json!({
        "pending": true,
        "secret_base32": secret_b32,
        "otpauth_uri": format!("otpauth://totp/Platform:{label}?secret={secret_b32}&issuer=Platform&algorithm=SHA1&digits=6&period=30"),
        "next": "POST /api/v1/auth/mfa/confirm with a 6-digit code from the app"
    })))
}

#[derive(serde::Deserialize)]
pub struct MfaConfirmRequest {
    pub code: String,
}

pub async fn confirm_mfa(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(req): Json<MfaConfirmRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let token = extract_bearer(&headers)?;
    let claims = verify_jwt(&state.config.jwt_signing_key, &token)?;
    let mut redis_conn = state.redis.clone();
    if is_jwt_revoked(&mut redis_conn, &claims.jti).await? {
        return Err(ApiError::Unauthorized("session has been revoked".into()));
    }
    let op_id: Uuid = claims
        .sub
        .parse()
        .map_err(|_| ApiError::Unauthorized("invalid subject uuid".into()))?;
    check_sliding_window_rate_limit(&state, &format!("mfa:{op_id}"), 10, 60).await?;

    let row = sqlx::query("SELECT email, role, mfa_pending_secret FROM operators WHERE id = $1")
        .bind(op_id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| ApiError::NotFound("operator not found".into()))?;
    let email: String = row.get("email");
    let role_str: String = row.get("role");
    let pending: Option<String> = row.get("mfa_pending_secret");
    let pending_hex = pending.ok_or_else(|| {
        ApiError::BadRequest("no pending mfa secret; request a new one".into())
    })?;
    let secret_bytes = hex::decode(&pending_hex)
        .map_err(|_| ApiError::Internal("pending mfa secret is corrupt".into()))?;

    let Some(step) = mfa::matched_totp_step(&secret_bytes, &req.code) else {
        return Err(ApiError::Unauthorized("invalid mfa code".into()));
    };
    let activated = sqlx::query(
        "UPDATE operators SET mfa_secret_hex = mfa_pending_secret, mfa_pending_secret = NULL, mfa_enabled = TRUE, mfa_last_step = $1 WHERE id = $2 AND mfa_pending_secret = $3",
    )
    .bind(step)
    .bind(op_id)
    .bind(&pending_hex)
    .execute(&state.db)
    .await?
    .rows_affected();
    if activated == 0 {
        return Err(ApiError::BadRequest(
            "pending mfa secret changed; retry with the newest secret".into(),
        ));
    }

    let verified_token = issue_tracked_token(
        &state,
        op_id,
        &email,
        &role_str,
        true,
        state.config.jwt_ttl_sec,
    )
    .await?;
    Ok(Json(json!({
        "ok": true,
        "mfa_enabled": true,
        "token": verified_token,
        "role": role_str,
    })))
}

pub async fn logout(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> AppResult<Json<serde_json::Value>> {
    let token = extract_bearer(&headers)?;
    let claims = verify_jwt(&state.config.jwt_signing_key, &token)?;
    let mut redis_conn = state.redis.clone();
    revoke_jwt(&mut redis_conn, &claims.jti, state.config.jwt_ttl_sec).await?;
    Ok(Json(json!({ "ok": true })))
}

pub async fn me(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> AppResult<Json<Claims>> {
    let token = extract_bearer(&headers)?;
    let claims = verify_jwt(&state.config.jwt_signing_key, &token)?;
    let mut redis_conn = state.redis.clone();
    if is_jwt_revoked(&mut redis_conn, &claims.jti).await? {
        return Err(ApiError::Unauthorized("session has been revoked".into()));
    }
    Ok(Json(claims))
}

pub async fn create_operator(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(req): Json<CreateOperatorRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let token = extract_bearer(&headers)?;
    let claims = verify_jwt(&state.config.jwt_signing_key, &token)?;
    if !claims.mfa {
        return Err(ApiError::Forbidden("mfa verification required".into()));
    }
    let caller_role = Role::from_str(&claims.role)?;
    check_permission(&caller_role, Permission::ManageOperators)?;

    let target_role = Role::from_str(req.role.as_deref().unwrap_or("operator"))?;
    let role_label = match target_role {
        Role::Admin => "admin",
        Role::Operator => "operator",
        Role::Auditor => "auditor",
        Role::BreakGlass => "break_glass",
    };

    let pw_hash = hash_password(&req.password)?;
    let new_id: Uuid = sqlx::query_scalar(
        "INSERT INTO operators (email, role, password_hash, active) VALUES ($1, $2, $3, TRUE) RETURNING id",
    )
    .bind(req.email.trim())
    .bind(role_label)
    .bind(&pw_hash)
    .fetch_one(&state.db)
    .await?;

    // Permanent fix for org-membership 403: every operator gets a default-org
    // membership at creation. Best-effort; migration 019 backfills if missing.
    if let Ok(Some(default_org_id)) = sqlx::query_scalar::<_, Uuid>(
        "SELECT id FROM organizations WHERE slug = 'default' AND active = TRUE",
    )
    .fetch_optional(&state.db)
    .await
    {
        if let Err(e) = sqlx::query(
            "INSERT INTO operator_org_memberships (operator_id, org_id, role) \
             VALUES ($1, $2, $3) ON CONFLICT (operator_id, org_id) DO NOTHING",
        )
        .bind(new_id)
        .bind(default_org_id)
        .bind(role_label)
        .execute(&state.db)
        .await
        {
            tracing::warn!(operator = %new_id, "default-org membership insert failed; migration 019 will backfill: {e}");
        }
    }

    let _ = audit::record_event(
        &state.db,
        &format!("operator:{}", claims.email),
        "operator.create",
        &format!("operator:{new_id}"),
        json!({ "email": req.email, "role": role_label }),
    )
    .await;

    Ok(Json(json!({
        "ok": true,
        "id": new_id,
        "email": req.email,
        "role": role_label
    })))
}
