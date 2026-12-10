use chrono::Utc;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use ring::signature::{self, UnparsedPublicKey};
use sqlx::{PgPool, Row};
use uuid::Uuid;

use crate::audit;
use crate::error::{ApiError, AppResult};

fn body_sha256(canonical: &str) -> String {
    let mut h = Sha256::new();
    h.update(canonical.as_bytes());
    hex::encode(h.finalize())
}

/// Verify an Ed25519 signature over the canonical JSON bytes. The public key is
/// deployment-managed and never accepted from an API request.
fn verify_policy_signature(canonical: &str, signature_hex: Option<&str>) -> AppResult<()> {
    let public_key_hex = std::env::var("MDM_POLICY_ED25519_PUBLIC_KEY_HEX")
        .map_err(|_| ApiError::Config("MDM_POLICY_ED25519_PUBLIC_KEY_HEX is not configured".into()))?;
    let public_key = hex::decode(public_key_hex.trim())
        .map_err(|_| ApiError::Config("MDM policy public key must be hex encoded".into()))?;
    if public_key.len() != 32 {
        return Err(ApiError::Config("MDM policy Ed25519 public key must be 32 bytes".into()));
    }
    let signature = signature_hex.ok_or_else(|| ApiError::BadRequest("policy signature required".into()))?;
    let signature = hex::decode(signature.trim())
        .map_err(|_| ApiError::BadRequest("policy signature must be hex encoded".into()))?;
    if signature.len() != 64 {
        return Err(ApiError::BadRequest("policy signature must be 64 bytes".into()));
    }
    UnparsedPublicKey::new(&signature::ED25519, public_key)
        .verify(canonical.as_bytes(), &signature)
        .map_err(|_| ApiError::Forbidden("invalid MDM policy signature".into()))
}

/// Create a new versioned policy document with canonical serialization + checksum.
pub async fn create_policy(
    pool: &PgPool,
    org_id: &str,
    name: &str,
    policy_type: &str,
    body: Value,
    created_by: &str,
    signature_hex: Option<&str>,
) -> AppResult<Value> {
    let canonical = audit::canonical_json(&body);
    verify_policy_signature(&canonical, signature_hex)?;
    let hash = body_sha256(&canonical);

    let mut tx = pool.begin().await?;
    // Serialize version allocation for this organization + policy name.
    sqlx::query("SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))")
        .bind(org_id)
        .bind(name)
        .execute(&mut *tx)
        .await?;
    let prev = sqlx::query(
        r#"SELECT version FROM mdm_policies WHERE org_id = $1 AND name = $2 ORDER BY version DESC LIMIT 1"#,
    )
    .bind(org_id)
    .bind(name)
    .fetch_optional(&mut *tx)
    .await?;

    let version: i64 = match prev {
        Some(r) => r.get::<i64, _>("version") + 1,
        None => 1,
    };

    // Deactivate prior active versions of same name
    sqlx::query(
        r#"UPDATE mdm_policies SET active = FALSE WHERE org_id = $1 AND name = $2 AND active = TRUE"#,
    )
    .bind(org_id)
    .bind(name)
    .execute(&mut *tx)
    .await?;

    let id = Uuid::new_v4();
    sqlx::query(
        r#"
        INSERT INTO mdm_policies
          (id, org_id, name, policy_type, version, canonical_body, body_json, body_sha256, signature_hex, signed_by, created_by, active)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,TRUE)
        "#,
    )
    .bind(id)
    .bind(org_id)
    .bind(name)
    .bind(policy_type)
    .bind(version)
    .bind(&canonical)
    .bind(&body)
    .bind(&hash)
    .bind(signature_hex)
    .bind(created_by)
    .bind(created_by)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;

    let _ = audit::record_event(
        pool,
        created_by,
        "mdm.policy.create",
        &format!("policy:{name}:v{version}"),
        json!({
            "policy_id": id,
            "org_id": org_id,
            "name": name,
            "version": version,
            "body_sha256": hash,
            "signed": signature_hex.is_some(),
        }),
    )
    .await;

    Ok(json!({
        "ok": true,
        "policy_id": id,
        "name": name,
        "version": version,
        "body_sha256": hash,
        "created_at": Utc::now().to_rfc3339(),
    }))
}

pub async fn get_active_policy(pool: &PgPool, org_id: &str, name: &str) -> AppResult<Value> {
    let row = sqlx::query(
        r#"
        SELECT id, name, policy_type, version, canonical_body, body_json, body_sha256, signature_hex, created_by, created_at, active
        FROM mdm_policies
        WHERE org_id = $1 AND name = $2 AND active = TRUE
        ORDER BY version DESC LIMIT 1
        "#,
    )
    .bind(org_id)
    .bind(name)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| ApiError::NotFound("policy not found".into()))?;

    let body: Value = row.get("body_json");
    let canonical = audit::canonical_json(&body);
    let expected = body_sha256(&canonical);
    let stored: String = row.get("body_sha256");
    if expected != stored {
        return Err(ApiError::Conflict("policy checksum mismatch — possible tampering".into()));
    }
    let signature_hex: Option<String> = row.get("signature_hex");
    verify_policy_signature(&canonical, signature_hex.as_deref())?;

    Ok(json!({
        "ok": true,
        "id": row.get::<Uuid, _>("id"),
        "name": row.get::<String, _>("name"),
        "policy_type": row.get::<String, _>("policy_type"),
        "version": row.get::<i64, _>("version"),
        "body": body,
        "canonical_body": canonical,
        "body_sha256": stored,
        "signature_hex": signature_hex,
        "created_by": row.get::<String, _>("created_by"),
        "created_at": row.get::<chrono::DateTime<chrono::Utc>, _>("created_at"),
        "integrity": "verified",
    }))
}

pub async fn assign_policy(
    pool: &PgPool,
    policy_id: Uuid,
    device_id: Option<Uuid>,
    group_id: Option<&str>,
    assigned_by: &str,
) -> AppResult<Value> {
    if device_id.is_none() || group_id.is_some() {
        return Err(ApiError::BadRequest("assign exactly one device_id; group assignments are not yet supported".into()));
    }
    let policy_exists = sqlx::query_scalar::<_, bool>("SELECT EXISTS(SELECT 1 FROM mdm_policies WHERE id = $1 AND active = TRUE)")
        .bind(policy_id)
        .fetch_one(pool)
        .await?;
    if !policy_exists {
        return Err(ApiError::NotFound("active policy not found".into()));
    }
    let id = Uuid::new_v4();
    sqlx::query(
        r#"
        INSERT INTO mdm_policy_assignments (id, policy_id, device_id, group_id, assigned_by, status)
        VALUES ($1,$2,$3,$4,$5,'assigned')
        ON CONFLICT DO NOTHING
        "#,
    )
    .bind(id)
    .bind(policy_id)
    .bind(device_id)
    .bind(group_id)
    .bind(assigned_by)
    .execute(pool)
    .await?;
    let id: Uuid = sqlx::query_scalar(
        "SELECT id FROM mdm_policy_assignments WHERE policy_id=$1 AND device_id=$2 AND revoked_at IS NULL AND status='assigned' ORDER BY assigned_at DESC LIMIT 1"
    )
    .bind(policy_id)
    .bind(device_id)
    .fetch_one(pool)
    .await?;

    let _ = audit::record_event(
        pool,
        assigned_by,
        "mdm.policy.assign",
        &format!("assignment:{id}"),
        json!({
            "assignment_id": id,
            "policy_id": policy_id,
            "device_id": device_id,
            "group_id": group_id,
        }),
    )
    .await;

    Ok(json!({"ok": true, "assignment_id": id}))
}
