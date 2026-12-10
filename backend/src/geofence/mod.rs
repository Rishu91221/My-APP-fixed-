use serde_json::{json, Value};
use sqlx::{PgPool, Row};
use uuid::Uuid;

use crate::audit;
use crate::error::AppResult;

fn haversine_m(lat1: f64, lon1: f64, lat2: f64, lon2: f64) -> f64 {
    let r = 6371000.0_f64;
    let p1 = lat1.to_radians();
    let p2 = lat2.to_radians();
    let dp = (lat2 - lat1).to_radians();
    let dl = (lon2 - lon1).to_radians();
    let a = (dp / 2.0).sin().powi(2) + p1.cos() * p2.cos() * (dl / 2.0).sin().powi(2);
    let c = 2.0 * a.sqrt().atan2((1.0 - a).sqrt());
    r * c
}

pub async fn create_geofence(
    pool: &PgPool,
    org_id: Option<Uuid>,
    name: &str,
    lat: f64,
    lon: f64,
    radius_m: f64,
    on_exit_action: &str,
    created_by: &str,
) -> AppResult<Value> {
    let id = Uuid::new_v4();
    sqlx::query(
        r#"
        INSERT INTO geofences (id, org_id, name, lat, lon, radius_m, on_exit_action, created_by)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
        "#,
    )
    .bind(id)
    .bind(org_id)
    .bind(name)
    .bind(lat)
    .bind(lon)
    .bind(radius_m.max(25.0))
    .bind(on_exit_action)
    .bind(created_by)
    .execute(pool)
    .await?;

    let _ = audit::record_event(
        pool,
        created_by,
        "geofence.create",
        &format!("geofence:{id}"),
        json!({"name": name, "lat": lat, "lon": lon, "radius_m": radius_m}),
    )
    .await;

    Ok(json!({"ok": true, "geofence_id": id}))
}

pub async fn bind_device(pool: &PgPool, geofence_id: Uuid, device_id: Uuid) -> AppResult<Value> {
    sqlx::query(
        r#"INSERT INTO geofence_device_bindings (geofence_id, device_id) VALUES ($1,$2) ON CONFLICT DO NOTHING"#,
    )
    .bind(geofence_id)
    .bind(device_id)
    .execute(pool)
    .await?;
    Ok(json!({"ok": true}))
}

/// Evaluate device position against bound fences; record enter/exit events.
pub async fn evaluate_position(
    pool: &PgPool,
    device_id: Uuid,
    lat: f64,
    lon: f64,
) -> AppResult<Value> {
    let rows = sqlx::query(
        r#"
        SELECT g.id, g.name, g.lat, g.lon, g.radius_m, g.on_exit_action
        FROM geofences g
        INNER JOIN geofence_device_bindings b ON b.geofence_id = g.id
        WHERE b.device_id = $1 AND g.active = TRUE
        "#,
    )
    .bind(device_id)
    .fetch_all(pool)
    .await?;

    let mut events = Vec::new();
    for r in rows {
        let id: Uuid = r.get("id");
        let glat: f64 = r.get("lat");
        let glon: f64 = r.get("lon");
        let radius: f64 = r.get("radius_m");
        let dist = haversine_m(lat, lon, glat, glon);
        let inside = dist <= radius;
        let event_type = if inside { "inside" } else { "outside" };
        sqlx::query(
            r#"INSERT INTO geofence_events (geofence_id, device_id, event_type, lat, lon) VALUES ($1,$2,$3,$4,$5)"#,
        )
        .bind(id)
        .bind(device_id)
        .bind(event_type)
        .bind(lat)
        .bind(lon)
        .execute(pool)
        .await?;

        if !inside {
            let action: String = r.get("on_exit_action");
            if action == "alert" || action == "incident" {
                let _ = crate::mdm::incidents::open_incident(
                    pool,
                    "high",
                    "geofence",
                    &format!("Device left geofence {}", r.get::<String, _>("name")),
                    json!({
                        "device_id": device_id,
                        "geofence_id": id,
                        "lat": lat,
                        "lon": lon,
                        "distance_m": dist,
                        "radius_m": radius,
                    }),
                    Some("geofence_events"),
                )
                .await;
            }
        }
        events.push(json!({
            "geofence_id": id,
            "name": r.get::<String, _>("name"),
            "distance_m": dist,
            "radius_m": radius,
            "status": event_type,
            "on_exit_action": r.get::<String, _>("on_exit_action"),
        }));
    }
    Ok(json!({"ok": true, "device_id": device_id, "evaluations": events}))
}

pub async fn list_geofences(pool: &PgPool, limit: i64) -> AppResult<Value> {
    let rows = sqlx::query(
        r#"SELECT id, name, lat, lon, radius_m, active, on_exit_action, created_by, created_at
           FROM geofences ORDER BY created_at DESC LIMIT $1"#,
    )
    .bind(limit.clamp(1, 200))
    .fetch_all(pool)
    .await?;
    let items: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            json!({
                "id": r.get::<Uuid, _>("id"),
                "name": r.get::<String, _>("name"),
                "lat": r.get::<f64, _>("lat"),
                "lon": r.get::<f64, _>("lon"),
                "radius_m": r.get::<f64, _>("radius_m"),
                "active": r.get::<bool, _>("active"),
                "on_exit_action": r.get::<String, _>("on_exit_action"),
                "created_by": r.get::<String, _>("created_by"),
                "created_at": r.get::<chrono::DateTime<chrono::Utc>, _>("created_at"),
            })
        })
        .collect();
    Ok(json!({"ok": true, "count": items.len(), "geofences": items}))
}
