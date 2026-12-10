use axum::extract::ws::{Message, WebSocket};
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use tracing::{debug, warn};
use uuid::Uuid;

use crate::auth::session::{is_jwt_revoked, Claims};
use crate::state::AppState;
use crate::stream::frame_hub::RelayFrame;

#[derive(Deserialize)]
struct OperatorSubCommand {
    cmd: String,
    device_id: Option<Uuid>,
    #[allow(dead_code)]
    stream_types: Option<Vec<String>>,
}

#[derive(Serialize)]
struct OperatorOutEvent {
    #[serde(rename = "type")]
    event_type: String,
    channel: String,
    device_id: Uuid,
    seq: u64,
    data_b64: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    mime_type: Option<String>,
}

#[derive(Deserialize)]
struct DeviceFrameIngest {
    #[serde(rename = "type")]
    frame_type: String,
    seq: Option<u64>,
    data_b64: String,
    #[serde(default)]
    mime_type: Option<String>,
}

/// True when the device is revoked, missing, or unreadable. Fails closed so a database error drops the socket.
async fn device_revoked(state: &AppState, device_id: Uuid) -> bool {
    sqlx::query_scalar::<_, String>("SELECT status FROM devices WHERE id = $1")
        .bind(device_id)
        .fetch_optional(&state.db)
        .await
        .map(|status| status.map_or(true, |s| s == "revoked"))
        .unwrap_or(true)
}

pub async fn handle_device_socket(mut socket: WebSocket, state: Arc<AppState>, device_id: Uuid) {
    debug!("Device WS connected: {device_id}");
    // Outbound channel: operator-dispatched envelopes are queued here by stream::device_relay::push_task.
    let (out_tx, mut out_rx) = tokio::sync::mpsc::channel::<String>(64);
    state.device_registry.register(device_id, out_tx.clone());
    metrics::gauge!("platform_ws_connections").increment(1.0);
    let mut revalidate = tokio::time::interval(std::time::Duration::from_secs(30));
    loop {
        let msg = tokio::select! {
            inbound = socket.next() => match inbound {
                Some(Ok(msg)) => msg,
                _ => break,
            },
            outbound = out_rx.recv() => match outbound {
                Some(frame) => {
                    if socket.send(Message::Text(frame)).await.is_err() {
                        break;
                    }
                    continue;
                }
                None => break,
            },
            _ = revalidate.tick() => {
                if device_revoked(&state, device_id).await {
                    break;
                }
                continue;
            }
        };
        match msg {
            Message::Text(text) => {
                if let Ok(frame) = serde_json::from_str::<DeviceFrameIngest>(&text) {
                    let seq = frame.seq.unwrap_or(0);
                    let relay = RelayFrame {
                        device_id,
                        stream_type: frame.frame_type,
                        seq,
                        data_b64: frame.data_b64,
                        mime_type: frame.mime_type,
                    };
                    let _ = state.frame_tx.send(relay.clone());
                    let subject = format!("frames.{device_id}");
                    if let Ok(encoded) = serde_json::to_vec(&relay) {
                        let _ = state.nats.publish(subject, encoded.into()).await;
                    }
                } else {
                    // Frames without `data_b64` (e.g. the device's "hello") are not relayed; log them so they are not lost silently.
                    debug!(%device_id, "device text frame without data_b64 not relayed");
                }
            }
            Message::Binary(bin) => {
                use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
                let relay = RelayFrame {
                    device_id,
                    stream_type: "binary_frame".to_string(),
                    seq: 0,
                    data_b64: B64.encode(&bin),
                    mime_type: None,
                };
                let _ = state.frame_tx.send(relay);
            }
            Message::Close(_) => break,
            _ => {}
        }
    }
    state.device_registry.unregister(device_id, &out_tx);
    metrics::gauge!("platform_ws_connections").decrement(1.0);
    debug!("Device WS disconnected: {device_id}");
}

pub async fn handle_operator_socket(mut socket: WebSocket, state: Arc<AppState>, claims: Claims) {
    debug!("Operator WS connected: {}", claims.email);
    let mut subscribed_device: Option<Uuid> = None;
    let mut rx = state.frame_tx.subscribe();
    let mut revalidate = tokio::time::interval(std::time::Duration::from_secs(30));
    let mut redis_conn = state.redis.clone();

    loop {
        tokio::select! {
            inbound = socket.next() => {
                match inbound {
                    Some(Ok(Message::Text(text))) => {
                        if let Ok(sub) = serde_json::from_str::<OperatorSubCommand>(&text) {
                            if sub.cmd == "subscribe" {
                                // Authorize: device must exist and not be revoked before streaming.
                                match sub.device_id {
                                    Some(dev_id) => {
                                        if device_revoked(&state, dev_id).await {
                                            let nack = serde_json::json!({
                                                "ok": false,
                                                "error": "device_revoked_or_missing"
                                            });
                                            if socket.send(Message::Text(nack.to_string())).await.is_err() {
                                                break;
                                            }
                                        } else {
                                            let exists: Option<uuid::Uuid> = sqlx::query_scalar(
                                                "SELECT id FROM devices WHERE id = $1"
                                            )
                                            .bind(dev_id)
                                            .fetch_optional(&state.db)
                                            .await
                                            .ok()
                                            .flatten();
                                            if exists.is_none() {
                                                let nack = serde_json::json!({
                                                    "ok": false,
                                                    "error": "unknown_device"
                                                });
                                                if socket.send(Message::Text(nack.to_string())).await.is_err() {
                                                    break;
                                                }
                                            } else {
                                                subscribed_device = Some(dev_id);
                                                let ack = serde_json::json!({
                                                    "ok": true,
                                                    "subscribed_device": subscribed_device
                                                });
                                                if socket.send(Message::Text(ack.to_string())).await.is_err() {
                                                    break;
                                                }
                                            }
                                        }
                                    }
                                    None => {
                                        let nack = serde_json::json!({
                                            "ok": false,
                                            "error": "device_id_required"
                                        });
                                        if socket.send(Message::Text(nack.to_string())).await.is_err() {
                                            break;
                                        }
                                    }
                                }
                            } else if sub.cmd == "unsubscribe" {
                                subscribed_device = None;
                            }
                        }
                    }
                    Some(Ok(Message::Close(_))) | None => break,
                    Some(Err(e)) => {
                        warn!("Operator WS error: {e}");
                        break;
                    }
                    _ => {}
                }
            }
            _ = revalidate.tick() => {
                // Fails closed: a Redis error also drops the socket.
                if is_jwt_revoked(&mut redis_conn, &claims.jti).await.unwrap_or(true) {
                    break;
                }
            }
            relayed = rx.recv() => {
                match relayed {
                    Ok(frame) => {
                        if let Some(target_dev) = subscribed_device {
                            if frame.device_id == target_dev {
                                let out = OperatorOutEvent {
                                    channel: frame.stream_type.clone(),
                                    event_type: frame.stream_type.clone(),
                                    device_id: frame.device_id,
                                    seq: frame.seq,
                                    data_b64: frame.data_b64.clone(),
                                    mime_type: frame.mime_type.clone(),
                                };
                                if let Ok(json_txt) = serde_json::to_string(&out) {
                                    if socket.send(Message::Text(json_txt)).await.is_err() {
                                        break;
                                    }
                                }
                            }
                        }
                    }
                    Err(tokio::sync::broadcast::error::RecvError::Lagged(n)) => {
                        metrics::counter!("platform_stream_frames_lagged_total").increment(n);
                        continue;
                    }
                    Err(_) => break,
                }
            }
        }
    }
    debug!("Operator WS closed: {}", claims.email);
}
