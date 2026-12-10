use axum::extract::{State, WebSocketUpgrade};
use axum::response::IntoResponse;
use axum::http::{HeaderMap, Method, Uri};
use crate::auth::device_auth::verify_device_request;
use std::sync::Arc;

use crate::auth::session::{is_jwt_revoked, verify_jwt};
use crate::error::ApiError;
use crate::gateway::ws_handler;
use crate::state::AppState;

pub async fn operator_ws_upgrade(
    ws: WebSocketUpgrade,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiError> {
    // Token is accepted only from the subprotocol header: query-string tokens leak into logs and proxies.
    let token = bearer_from_subprotocol(&headers)
        .ok_or_else(|| ApiError::Unauthorized("missing ws token".into()))?;
    let claims = verify_jwt(&state.config.jwt_signing_key, &token)?;
    let mut redis_conn = state.redis.clone();
    if is_jwt_revoked(&mut redis_conn, &claims.jti).await? {
        return Err(ApiError::Unauthorized("session has been revoked".into()));
    }
    if !claims.mfa {
        return Err(ApiError::Forbidden("mfa verification required for stream ws".into()));
    }
    Ok(ws
        .protocols(["operator-stream.v1"])
        .on_upgrade(move |socket| ws_handler::handle_operator_socket(socket, state, claims)))
}

/// Browsers can't set headers on a WebSocket, so the dashboard sends its token
/// as a `bearer.<token>` subprotocol entry.
fn bearer_from_subprotocol(headers: &HeaderMap) -> Option<String> {
    headers
        .get_all("sec-websocket-protocol")
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(','))
        .map(str::trim)
        .find_map(|p| p.strip_prefix("bearer.").map(str::to_string))
}

pub async fn device_ws_upgrade(
    ws: WebSocketUpgrade,
    State(state): State<Arc<AppState>>,
    method: Method,
    uri: Uri,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiError> {
    // The device must prove possession of its key with the same signed headers as its HTTP routes.
    let verified = verify_device_request(&state, &headers, method.as_str(), uri.path(), &[]).await?;
    let device_id = verified.device_id;
    Ok(ws.on_upgrade(move |socket| ws_handler::handle_device_socket(socket, state, device_id)))
}
