//! Managed Google Play / Android Management API integration surface.
//!
//! Requires operator-supplied Google Cloud service account with Android Management API enabled
//! and an enterprise bound via the Android Enterprise enrollment flow.

use serde_json::{json, Value};
use sqlx::PgPool;
use uuid::Uuid;

use crate::audit;
use crate::error::{ApiError, AppResult};

/// Store EMM enterprise binding metadata (service account JSON must be encrypted at rest by caller).
pub async fn upsert_emm_config(
    pool: &PgPool,
    org_id: Uuid,
    enterprise_id: &str,
    service_account_json_enc: Option<&[u8]>,
    actor: &str,
) -> AppResult<Value> {
    sqlx::query(
        r#"
        INSERT INTO emm_config (org_id, enterprise_id, service_account_json_enc, play_iframe_enabled, updated_at)
        VALUES ($1,$2,$3,TRUE,NOW())
        ON CONFLICT (org_id) DO UPDATE SET
          enterprise_id = EXCLUDED.enterprise_id,
          service_account_json_enc = COALESCE(EXCLUDED.service_account_json_enc, emm_config.service_account_json_enc),
          play_iframe_enabled = TRUE,
          updated_at = NOW()
        "#,
    )
    .bind(org_id)
    .bind(enterprise_id)
    .bind(service_account_json_enc)
    .execute(pool)
    .await?;

    let _ = audit::record_event(
        pool,
        actor,
        "emm.config.upsert",
        &format!("org:{org_id}"),
        json!({"enterprise_id": enterprise_id, "play_iframe_enabled": true}),
    )
    .await;

    Ok(json!({
        "ok": true,
        "enterprise_id": enterprise_id,
        "status": "configured",
        "next_steps": [
            "Enable Android Management API on the Google Cloud project",
            "Complete enterprise enrollment (signup URL / ESA)",
            "Use enrollmentTokens.create for device provisioning",
            "Use enterprises.applications for Managed Google Play product approval"
        ]
    }))
}

pub async fn get_emm_status(pool: &PgPool, org_id: Uuid) -> AppResult<Value> {
    let row = sqlx::query(
        r#"SELECT enterprise_id, play_iframe_enabled, updated_at,
                  (service_account_json_enc IS NOT NULL) AS has_sa
           FROM emm_config WHERE org_id = $1"#,
    )
    .bind(org_id)
    .fetch_optional(pool)
    .await?;

    match row {
        None => Ok(json!({
            "ok": true,
            "configured": false,
            "hint": "Upload Android Management API service account + enterprise id"
        })),
        Some(r) => {
            use sqlx::Row;
            Ok(json!({
                "ok": true,
                "configured": true,
                "enterprise_id": r.get::<Option<String>, _>("enterprise_id"),
                "has_service_account": r.get::<bool, _>("has_sa"),
                "play_iframe_enabled": r.get::<bool, _>("play_iframe_enabled"),
                "updated_at": r.get::<chrono::DateTime<chrono::Utc>, _>("updated_at"),
                "api": "androidmanagement.googleapis.com",
            }))
        }
    }
}

/// Build the external Google API URL the operator/backend worker should call (no network without credentials).
pub fn enrollment_token_request_plan(enterprise_id: &str, duration: &str) -> Value {
    json!({
        "method": "POST",
        "url": format!("https://androidmanagement.googleapis.com/v1/{}/enrollmentTokens", enterprise_id),
        "body": {
            "duration": duration,
            "policyName": format!("{}/policies/default", enterprise_id),
            "oneTimeOnly": true
        },
        "auth": "OAuth2 service account → androidmanagement.googleapis.com",
        "note": "Execute only when service account credentials are configured; this platform records the plan and stores resulting tokens when the worker is enabled."
    })
}

pub async fn plan_enrollment_token(
    pool: &PgPool,
    org_id: Uuid,
    actor: &str,
) -> AppResult<Value> {
    let status = get_emm_status(pool, org_id).await?;
    let enterprise_id = status
        .get("enterprise_id")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| ApiError::BadRequest("EMM enterprise_id not configured".into()))?;

    let plan = enrollment_token_request_plan(enterprise_id, "3600s");
    let _ = audit::record_event(
        pool,
        actor,
        "emm.enrollment_token.plan",
        &format!("org:{org_id}"),
        plan.clone(),
    )
    .await;
    Ok(json!({"ok": true, "plan": plan, "configured": status.get("configured")}))
}
