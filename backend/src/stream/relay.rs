use futures_util::StreamExt;
use std::sync::Arc;
use tracing::{error, info};

use crate::state::AppState;
use crate::stream::frame_hub::RelayFrame;

pub async fn run_nats_frame_relay(state: Arc<AppState>, shutdown: tokio_util::sync::CancellationToken) {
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
        if let Ok(frame) = serde_json::from_slice::<RelayFrame>(&msg.payload) {
            let _ = state.frame_tx.send(frame);
        }
    }
}
