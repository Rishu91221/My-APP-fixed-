use axum::extract::DefaultBodyLimit;
use axum::extract::State;
use axum::http::{HeaderName, Method, StatusCode};
use axum::response::IntoResponse;
use axum::routing::{get, post};
use axum::Router;
use serde_json::json;
use std::sync::Arc;
use std::time::Duration;
use tower::ServiceBuilder;
use tower_http::cors::{AllowOrigin, CorsLayer};
use tower_http::timeout::TimeoutLayer;
use tower_http::trace::TraceLayer;
use tower_http::catch_panic::CatchPanicLayer;
use tower_http::request_id::{MakeRequestUuid, PropagateRequestIdLayer, SetRequestIdLayer};

use crate::auth::handlers as auth_handlers;
use crate::gateway::{device_routes, operator_routes, stream_routes};
use crate::state::AppState;

async fn health_handler() -> impl IntoResponse {
    axum::Json(json!({ "status": "ok" }))
}

async fn ready_handler(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    let db_ok = sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(&state.db).await.is_ok();
    let mut redis_ok = false;
    {
        let mut conn = state.redis.clone();
        redis_ok = redis::cmd("PING").query_async::<String>(&mut conn).await
            .map(|s| s.eq_ignore_ascii_case("PONG")).unwrap_or(false);
    }
    let nats_ok = true;
    let ready = db_ok && redis_ok;
    let body = json!({ "status": if ready { "ready" } else { "not_ready" }, "db": db_ok, "redis": redis_ok, "nats": nats_ok });
    if ready { (StatusCode::OK, axum::Json(body)).into_response() }
    else { (StatusCode::SERVICE_UNAVAILABLE, axum::Json(body)).into_response() }
}

async fn metrics_handler(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    state.metrics.render()
}

pub fn build_router(state: Arc<AppState>) -> Router {
    let origins: Vec<axum::http::HeaderValue> = state.config.cors_allowed_origins.iter()
        .filter_map(|o| axum::http::HeaderValue::from_str(o).ok()).collect();
    // Fail-open for local dev when ALLOWED_ORIGINS is empty: mirror request origin.
    // Production should set ALLOWED_ORIGINS explicitly (comma-separated).
    let cors = if origins.is_empty() {
        tracing::warn!("ALLOWED_ORIGINS empty — using permissive CORS (dev only)");
        CorsLayer::new()
            .allow_origin(AllowOrigin::mirror_request())
            .allow_methods([Method::GET, Method::POST, Method::PUT, Method::PATCH, Method::DELETE, Method::OPTIONS])
            .allow_headers([
                axum::http::header::AUTHORIZATION,
                axum::http::header::CONTENT_TYPE,
                axum::http::header::ACCEPT,
                axum::http::HeaderName::from_static("x-request-id"),
            ])
            .expose_headers([
                axum::http::header::CONTENT_DISPOSITION,
                axum::http::header::CONTENT_TYPE,
                axum::http::header::CONTENT_LENGTH,
            ])
            .allow_credentials(true)
    } else {
        CorsLayer::new()
            .allow_origin(AllowOrigin::list(origins))
            .allow_methods([Method::GET, Method::POST, Method::PUT, Method::PATCH, Method::DELETE, Method::OPTIONS])
            .allow_headers([
                axum::http::header::AUTHORIZATION,
                axum::http::header::CONTENT_TYPE,
                axum::http::header::ACCEPT,
                axum::http::HeaderName::from_static("x-request-id"),
            ])
            .expose_headers([
                axum::http::header::CONTENT_DISPOSITION,
                axum::http::header::CONTENT_TYPE,
                axum::http::header::CONTENT_LENGTH,
            ])
            .allow_credentials(true)
    };

    let api = Router::new()
        .route("/healthz", get(health_handler))
        .route("/readyz", get(ready_handler))
        .route("/metrics", get(metrics_handler))
        .route("/api/v1/auth/login", post(auth_handlers::login))
        .route("/api/v1/auth/mfa/verify", post(auth_handlers::verify_mfa))
        .route("/api/v1/auth/logout", post(auth_handlers::logout))
        .route("/api/v1/auth/me", get(auth_handlers::me))
        .route("/api/v1/auth/password", post(auth_handlers::change_password))
        .route("/api/v1/auth/mfa/regenerate", post(auth_handlers::regenerate_mfa))
        .route("/api/v1/auth/mfa/confirm", post(auth_handlers::confirm_mfa))
        .route("/api/v1/auth/operators", post(auth_handlers::create_operator))
        .route("/api/v1/devices", get(operator_routes::list_devices).post(operator_routes::enroll_device))
        .route("/api/v1/devices/{id}", get(operator_routes::get_device))
        .route("/api/v1/devices/{id}/ping", post(operator_routes::ping_device))
        .route("/api/v1/devices/{id}/revoke", post(operator_routes::revoke_device))
        .route("/api/v1/devices/{id}/erase", post(operator_routes::erase_device_data))
        .route("/api/v1/tasks", get(operator_routes::list_tasks).post(operator_routes::create_task))
        .route("/api/v1/tasks/{id}", get(operator_routes::get_task))
        .route("/api/v1/tasks/{id}/cancel", post(operator_routes::cancel_task))
        .route("/api/v1/audit/verify", get(operator_routes::verify_audit_endpoint))
        .route("/api/v1/mdm/policies", post(operator_routes::mdm_create_policy))
        .route("/api/v1/mdm/policies/active", get(operator_routes::mdm_get_policy))
        .route("/api/v1/mdm/policies/{id}/assign", post(operator_routes::mdm_assign_policy))
        .route("/api/v1/mdm/incidents", get(operator_routes::mdm_list_incidents))
        .route("/api/v1/mdm/audit/verify-incident", post(operator_routes::mdm_verify_audit))
        .route("/api/v1/approvals", get(operator_routes::approval_list).post(operator_routes::approval_request))
        .route("/api/v1/approvals/{id}/decide", post(operator_routes::approval_decide))
        .route("/api/v1/geofences", get(operator_routes::geofence_list).post(operator_routes::geofence_create))
        .route("/api/v1/geofences/{id}/bind", post(operator_routes::geofence_bind))
        .route("/api/v1/geofences/evaluate", post(operator_routes::geofence_evaluate))
        .route("/api/v1/tenants", get(operator_routes::tenant_list).post(operator_routes::tenant_create))
        .route("/api/v1/emm/config", post(operator_routes::emm_config))
        .route("/api/v1/emm/status", get(operator_routes::emm_status))
        .route("/api/v1/emm/enrollment-plan", post(operator_routes::emm_enrollment_plan))
        .route("/api/v1/zerotouch/config", post(operator_routes::zerotouch_config))
        .route("/api/v1/zerotouch/status", get(operator_routes::zerotouch_status))
        .route("/api/v1/audit/export", get(operator_routes::export_audit_bundle))
        .route("/api/v1/audit/anchors/{id}/published", get(operator_routes::verify_anchor_published))
        .route("/api/v1/audit", get(operator_routes::list_audit))
        .route("/api/v1/audit/{seq}", get(operator_routes::get_audit_entry))
        .route("/api/v1/audit/merkle/{seq}", get(operator_routes::get_audit_merkle_proof))
        .route("/api/v1/deadman/status", get(operator_routes::get_deadman_status))
        .route("/api/v1/deadman/arm", post(operator_routes::arm_deadman))
        .route("/api/v1/deadman/heartbeat", post(operator_routes::heartbeat_deadman))
        .route("/api/v1/deadman/recover", post(operator_routes::recover_deadman))
        .route("/api/v1/deadman/disarm", post(operator_routes::disarm_deadman))
        .route("/api/v1/deadman/shares/export", post(operator_routes::export_deadman_shares))
        .route("/api/v1/loot", get(operator_routes::list_loot))
        .route("/api/v1/loot/{id}", get(operator_routes::get_loot))
        .route("/api/v1/loot/{id}/decrypt", post(operator_routes::decrypt_loot))
        .route("/api/v1/loot/{id}/keep", post(operator_routes::keep_capture))
        .route("/api/v1/loot/{id}/discard", post(operator_routes::discard_capture))
        .route("/api/v1/apk/builds", get(operator_routes::list_apk_builds).post(operator_routes::start_apk_build))
        .route("/api/v1/apk/builds/{id}", get(operator_routes::get_apk_build))
        .route("/api/v1/handshake", post(device_routes::handshake_endpoint))
        .route("/api/v1/poll", post(device_routes::poll_endpoint))
        .route("/api/v1/telemetry", post(device_routes::telemetry_endpoint))
        .route("/api/v1/attestation/verify", post(device_routes::attestation_endpoint))
        .route("/api/v1/upload/chunk", post(device_routes::upload_chunk_endpoint))
        .layer(TimeoutLayer::new(Duration::from_secs(30)))
        .layer(DefaultBodyLimit::max(2 * 1024 * 1024));

    // Binary downloads: no 30s timeout (APK/loot can exceed it → browser reports CORS/network error).
    let downloads = Router::new()
        .route("/api/v1/apk/builds/{id}/download", get(operator_routes::download_apk_build))
        .route("/api/v1/loot/{id}/download", get(operator_routes::download_loot))
        .layer(TimeoutLayer::new(Duration::from_secs(600)))
        .layer(DefaultBodyLimit::max(2 * 1024 * 1024));

    let ws = Router::new()
        .route("/api/v1/ws", get(stream_routes::operator_ws_upgrade))
        .route("/api/v1/ws/device", get(stream_routes::device_ws_upgrade));

    Router::new()
        .merge(api)
        .merge(downloads)
        .merge(ws)
        .layer(
            ServiceBuilder::new()
                .layer(CatchPanicLayer::new())
                .layer(SetRequestIdLayer::new(HeaderName::from_static("x-request-id"), MakeRequestUuid))
                .layer(PropagateRequestIdLayer::new(HeaderName::from_static("x-request-id")))
                .layer(TraceLayer::new_for_http())
                .layer(cors),
        )
        .with_state(state)
}
