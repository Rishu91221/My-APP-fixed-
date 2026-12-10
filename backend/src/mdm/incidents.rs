use serde_json::{json, Value};
use sqlx::{PgPool, Row};
use uuid::Uuid;

use crate::audit;
use crate::error::AppResult;

pub async fn open_incident(
    pool: &PgPool,
    severity: &str,
    category: &str,
    title: &str,
    details: Value,
    evidence_ref: Option<&str>,
) -> AppResult<Uuid> {
    let id = Uuid::new_v4();
    sqlx::query(
        r#"
        INSERT INTO security_incidents (id, severity, category, title, details_json, evidence_ref, status)
        VALUES ($1,$2,$3,$4,$5,$6,'open')
        "#,
    )
    .bind(id)
    .bind(severity)
    .bind(category)
    .bind(title)
    .bind(&details)
    .bind(evidence_ref)
    .execute(pool)
    .await?;

    let _ = audit::record_event(
        pool,
        "system",
        "security.incident.open",
        &format!("incident:{id}"),
        json!({
            "incident_id": id,
            "severity": severity,
            "category": category,
            "title": title,
            "evidence_ref": evidence_ref,
        }),
    )
    .await;

    Ok(id)
}

/// Run audit chain verification; open a high-severity incident on failure.
pub async fn verify_audit_or_incident(pool: &PgPool) -> AppResult<Value> {
    let report = crate::audit::verify::verify_audit_chain(pool).await?;
    let as_json = serde_json::json!({
        "valid": report.valid,
        "checked_entries": report.checked_entries,
        "head_hash": report.head_hash,
        "broken_at_seq": report.broken_at_seq,
        "anchor_chain_valid": report.anchor_chain_valid,
    });
    if !report.valid {
        let _ = open_incident(
            pool,
            "critical",
            "audit_integrity",
            "Audit chain verification failed",
            as_json.clone(),
            Some("audit_log"),
        )
        .await;
    }
    Ok(as_json)
}

pub async fn list_open_incidents(pool: &PgPool, limit: i64) -> AppResult<Value> {
    let rows = sqlx::query(
        r#"
        SELECT id, severity, category, title, details_json, evidence_ref, status, created_at
        FROM security_incidents
        WHERE status = 'open'
        ORDER BY created_at DESC
        LIMIT $1
        "#,
    )
    .bind(limit.clamp(1, 200))
    .fetch_all(pool)
    .await?;

    let items: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            json!({
                "id": r.get::<Uuid, _>("id"),
                "severity": r.get::<String, _>("severity"),
                "category": r.get::<String, _>("category"),
                "title": r.get::<String, _>("title"),
                "details": r.get::<Value, _>("details_json"),
                "evidence_ref": r.get::<Option<String>, _>("evidence_ref"),
                "status": r.get::<String, _>("status"),
                "created_at": r.get::<chrono::DateTime<chrono::Utc>, _>("created_at"),
            })
        })
        .collect();

    Ok(json!({"ok": true, "count": items.len(), "incidents": items}))
}
