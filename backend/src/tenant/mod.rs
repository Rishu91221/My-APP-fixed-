use serde_json::{json, Value};
use sqlx::{PgPool, Row};
use uuid::Uuid;

use crate::audit;
use crate::error::{ApiError, AppResult};

pub async fn list_orgs(pool: &PgPool) -> AppResult<Value> {
    let rows = sqlx::query(
        r#"SELECT id, slug, name, active, created_at FROM organizations ORDER BY name"#,
    )
    .fetch_all(pool)
    .await?;
    let items: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            json!({
                "id": r.get::<Uuid, _>("id"),
                "slug": r.get::<String, _>("slug"),
                "name": r.get::<String, _>("name"),
                "active": r.get::<bool, _>("active"),
                "created_at": r.get::<chrono::DateTime<chrono::Utc>, _>("created_at"),
            })
        })
        .collect();
    Ok(json!({"ok": true, "organizations": items}))
}

pub async fn create_org(pool: &PgPool, slug: &str, name: &str, actor: &str) -> AppResult<Value> {
    let id = Uuid::new_v4();
    sqlx::query(
        r#"INSERT INTO organizations (id, slug, name) VALUES ($1,$2,$3)"#,
    )
    .bind(id)
    .bind(slug)
    .bind(name)
    .execute(pool)
    .await
    .map_err(|e| {
        if let sqlx::Error::Database(db) = &e {
            if db.constraint().is_some() {
                return ApiError::Conflict("organization slug already exists".into());
            }
        }
        ApiError::from(e)
    })?;

    let _ = audit::record_event(
        pool,
        actor,
        "tenant.org.create",
        &format!("org:{id}"),
        json!({"slug": slug, "name": name}),
    )
    .await;

    Ok(json!({"ok": true, "id": id, "slug": slug, "name": name}))
}

pub async fn ensure_membership(
    pool: &PgPool,
    operator_id: Uuid,
    org_id: Uuid,
    role: &str,
) -> AppResult<()> {
    sqlx::query(
        r#"
        INSERT INTO operator_org_memberships (operator_id, org_id, role)
        VALUES ($1,$2,$3)
        ON CONFLICT (operator_id, org_id) DO UPDATE SET role = EXCLUDED.role
        "#,
    )
    .bind(operator_id)
    .bind(org_id)
    .bind(role)
    .execute(pool)
    .await?;
    Ok(())
}
