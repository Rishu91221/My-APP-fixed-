use futures_util::StreamExt;
use std::sync::Arc;
use tracing::{error, info, warn};

use crate::state::AppState;
use crate::stream::frame_hub::RelayFrame;

const MAX_RELAY_FRAME_BYTES: usize = 1024 * 1024;

fn is_valid_relay_subject(subject: &str) -> bool {
    !subject.is_empty()
        && subject.starts_with("frames.")
        && subject.len() > "frames.".len()
        && !subject.contains("..")
        && !subject.contains('*')
        && !subject.contains('>')
}

pub async fn run_nats_frame_relay(
    state: Arc<AppState>,
    shutdown: tokio_util::sync::CancellationToken,
) {
    let sub_res = state.nats.subscribe("frames.>").await;
    let Ok(mut sub) = sub_res else {
        error!("Failed to subscribe to NATS subject frames.>");
        return;
    };
    info!("NATS frame relay subscribed to frames.>");

    loop {
        let msg = tokio::select! {
            _ = shutdown.cancelled() => break,
            next = sub.next() => match next {
                Some(msg) => msg,
                None => break,
            },
        };

        if !is_valid_relay_subject(msg.subject.as_str()) {
            warn!(subject = %msg.subject, "Dropping NATS relay frame with invalid subject");
            continue;
        }

        if msg.payload.len() > MAX_RELAY_FRAME_BYTES {
            warn!(
                subject = %msg.subject,
                bytes = msg.payload.len(),
                max_bytes = MAX_RELAY_FRAME_BYTES,
                "Dropping oversized NATS relay frame"
            );
            continue;
        }

        match serde_json::from_slice::<RelayFrame>(&msg.payload) {
            Ok(frame) => {
                // Ignore SendError when no WebSocket subscribers are currently listening.
                let _ = state.frame_tx.send(frame);
            }
            Err(err) => {
                warn!(
                    subject = %msg.subject,
                    error = %err,
                    "Failed to decode NATS relay frame payload"
                );
            }
        }
    }

    info!("NATS frame relay stopped");
}
