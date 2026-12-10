use serde::{Deserialize, Serialize};
use tokio::sync::broadcast;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RelayFrame {
    pub device_id: Uuid,
    pub stream_type: String,
    pub seq: u64,
    pub data_b64: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mime_type: Option<String>,
}

pub fn new_frame_hub(capacity: usize) -> (broadcast::Sender<RelayFrame>, broadcast::Receiver<RelayFrame>) {
    broadcast::channel(capacity)
}
