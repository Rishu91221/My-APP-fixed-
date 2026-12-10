//! Android zero-touch enrollment customer API surface.
//! Requires Google zero-touch customer account + service account from the reseller/customer portal.

use serde_json::{json, Value};
use sqlx::PgPool;
use uuid::Uuid;

use crate::audit;
use crate::error::AppResult;

pub async fn upsert_config(
    pool: &PgPool,
    org_id: Uuid,
    customer_id: &str,
    service_account_json_enc: Option<&[u8]>,
    actor: &str,
) -> AppResult<Value> {
    sqlx::query(
        r#"
        INSERT INTO zerotouch_config (org_id, customer_id, service_account_json_enc, updated_at)
        VALUES ($1,$2,$3,NOW())
        ON CONFLICT (org_id) DO UPDATE SET
          customer_id = EXCLUDED.customer_id,
          service_account_json_enc = COALESCE(EXCLUDED.service_account_json_enc, zerotouch_config.service_account_json_enc),
          updated_at = NOW()
        "#,
    )
    .bind(org_id)
    .bind(customer_id)
    .bind(service_account_json_enc)
    .execute(pool)
    .await?;

    let _ = audit::record_event(
        pool,
        actor,
        "zerotouch.config.upsert",
        &format!("org:{org_id}"),
        json!({"customer_id": customer_id}),
    )
    .await;

    Ok(json!({
        "ok": true,
        "customer_id": customer_id,
        "next_steps": [
            "Create a zero-touch customer in the partner portal or via reseller",
            "Bind this DPC/APK as the default provisioning application",
            "Assign devices by IMEI/serial in the zero-touch console",
            "Devices will auto-provision on first boot when purchased through the program"
        ]
    }))
}

pub async fn status(pool: &PgPool, org_id: Uuid) -> AppResult<Value> {
    let row = sqlx::query(
        r#"SELECT customer_id, updated_at, (service_account_json_enc IS NOT NULL) AS has_sa
           FROM zerotouch_config WHERE org_id = $1"#,
    )
    .bind(org_id)
    .fetch_optional(pool)
    .await?;
    match row {
        None => Ok(json!({"ok": true, "configured": false})),
        Some(r) => {
            use sqlx::Row;
            Ok(json!({
                "ok": true,
                "configured": true,
                "customer_id": r.get::<Option<String>, _>("customer_id"),
                "has_service_account": r.get::<bool, _>("has_sa"),
                "api": "androiddeviceprovisioning.googleapis.com",
            }))
        }
    }
}

pub fn configuration_plan(customer_id: &str, dpc_package: &str) -> Value {
    json!({
        "method": "POST",
        "url": format!("https://androiddeviceprovisioning.googleapis.com/v1/customers/{}/configurations", customer_id),
        "body": {
            "configurationName": "Platform Enterprise",
            "dpcPackageName": dpc_package,
            "companyName": "Platform",
            "isDefault": true
        },
        "auth": "OAuth2 service account for Android Device Provisioning Partner API"
    })
}
