use chrono::{Duration, Utc};
use serde_json::{json, Value};
use sqlx::{PgPool, Row};
use uuid::Uuid;

use crate::audit;
use crate::error::{ApiError, AppResult};
use crate::mdm;

/// Dual-control: request approval for a sensitive action. Returns request id (pending).
pub async fn request_approval(
    pool: &PgPool,
    org_id: Option<Uuid>,
    action: &str,
    resource: &str,
    payload: Value,
    requested_by: &str,
    required_approvals: i32,
    ttl_minutes: i64,
) -> AppResult<Value> {
    let id = Uuid::new_v4();
    let corr = mdm::new_correlation_id();
    let expires = Utc::now() + Duration::minutes(ttl_minutes.clamp(5, 24 * 60));
    sqlx::query(
        r#"
        INSERT INTO approval_requests
          (id, org_id, action, resource, payload_json, requested_by, status, required_approvals, expires_at, correlation_id)
        VALUES ($1,$2,$3,$4,$5,$6,'pending',$7,$8,$9)
        "#,
    )
    .bind(id)
    .bind(org_id)
    .bind(action)
    .bind(resource)
    .bind(&payload)
    .bind(requested_by)
    .bind(required_approvals.clamp(1, 5))
    .bind(expires)
    .bind(&corr)
    .execute(pool)
    .await?;

    let _ = audit::record_event(
        pool,
        requested_by,
        "approval.request",
        &format!("approval:{id}"),
        json!({
            "action": action,
            "resource": resource,
            "required_approvals": required_approvals,
            "correlation_id": corr,
            "expires_at": expires,
        }),
    )
    .await;

    Ok(json!({
        "ok": true,
        "approval_id": id,
        "status": "pending",
        "correlation_id": corr,
        "expires_at": expires,
        "hint": "Another authorized administrator must approve before execution",
    }))
}

pub async fn decide(
    pool: &PgPool,
    request_id: Uuid,
    decided_by: &str,
    approve: bool,
    note: Option<&str>,
) -> AppResult<Value> {
    let row = sqlx::query(
        r#"SELECT id, requested_by, status, required_approvals, expires_at, action, resource, payload_json
           FROM approval_requests WHERE id = $1"#,
    )
    .bind(request_id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| ApiError::NotFound("approval request not found".into()))?;

    let status: String = row.get("status");
    if status != "pending" {
        return Err(ApiError::Conflict(format!("request is {status}")));
    }
    let requested_by: String = row.get("requested_by");
    if requested_by == decided_by {
        return Err(ApiError::Forbidden(
            "requester cannot approve their own dual-control request".into(),
        ));
    }
    let expires: Option<chrono::DateTime<Utc>> = row.get("expires_at");
    if let Some(exp) = expires {
        if exp < Utc::now() {
            sqlx::query("UPDATE approval_requests SET status = 'expired' WHERE id = $1")
                .bind(request_id)
                .execute(pool)
                .await?;
            return Err(ApiError::Conflict("approval request expired".into()));
        }
    }

    let decision = if approve { "approved" } else { "rejected" };
    sqlx::query(
        r#"
        INSERT INTO approval_decisions (request_id, decided_by, decision, note)
        VALUES ($1,$2,$3,$4)
        ON CONFLICT (request_id, decided_by) DO UPDATE SET decision = EXCLUDED.decision, note = EXCLUDED.note, decided_at = NOW()
        "#,
    )
    .bind(request_id)
    .bind(decided_by)
    .bind(decision)
    .bind(note)
    .execute(pool)
    .await?;

    let _ = audit::record_event(
        pool,
        decided_by,
        "approval.decide",
        &format!("approval:{request_id}"),
        json!({ "decision": decision, "note": note }),
    )
    .await;

    if !approve {
        sqlx::query("UPDATE approval_requests SET status = 'rejected' WHERE id = $1")
            .bind(request_id)
            .execute(pool)
            .await?;
        return Ok(json!({"ok": true, "status": "rejected"}));
    }

    let required: i32 = row.get("required_approvals");
    let count: i64 = sqlx::query_scalar(
        r#"SELECT COUNT(*) FROM approval_decisions WHERE request_id = $1 AND decision = 'approved'"#,
    )
    .bind(request_id)
    .fetch_one(pool)
    .await?;

    if count as i32 >= required {
        sqlx::query("UPDATE approval_requests SET status = 'approved' WHERE id = $1")
            .bind(request_id)
            .execute(pool)
            .await?;
        return Ok(json!({
            "ok": true,
            "status": "approved",
            "approvals": count,
            "required": required,
            "ready_to_execute": true,
            "action": row.get::<String, _>("action"),
            "resource": row.get::<String, _>("resource"),
            "payload": row.get::<Value, _>("payload_json"),
        }));
    }

    Ok(json!({
        "ok": true,
        "status": "pending",
        "approvals": count,
        "required": required,
        "ready_to_execute": false,
    }))
}

pub async fn list_pending(pool: &PgPool, limit: i64) -> AppResult<Value> {
    let rows = sqlx::query(
        r#"
        SELECT id, action, resource, requested_by, status, required_approvals, created_at, expires_at, correlation_id
        FROM approval_requests
        WHERE status = 'pending'
        ORDER BY created_at DESC
        LIMIT $1
        "#,
    )
    .bind(limit.clamp(1, 100))
    .fetch_all(pool)
    .await?;

    let items: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            json!({
                "id": r.get::<Uuid, _>("id"),
                "action": r.get::<String, _>("action"),
                "resource": r.get::<String, _>("resource"),
                "requested_by": r.get::<String, _>("requested_by"),
                "status": r.get::<String, _>("status"),
                "required_approvals": r.get::<i32, _>("required_approvals"),
                "created_at": r.get::<chrono::DateTime<Utc>, _>("created_at"),
                "expires_at": r.get::<Option<chrono::DateTime<Utc>>, _>("expires_at"),
                "correlation_id": r.get::<Option<String>, _>("correlation_id"),
            })
        })
        .collect();
    Ok(json!({"ok": true, "count": items.len(), "requests": items}))
}
