use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PriorityTier {
    High,
    Normal,
    Low,
}

pub fn classify_priority(priority: i32) -> PriorityTier {
    if priority >= 8 {
        PriorityTier::High
    } else if priority >= 4 {
        PriorityTier::Normal
    } else {
        PriorityTier::Low
    }
}

pub fn nats_subject_for_device(device_id: Uuid, priority: i32) -> String {
    let tier = match classify_priority(priority) {
        PriorityTier::High => "high",
        PriorityTier::Normal => "normal",
        PriorityTier::Low => "low",
    };
    format!("device.{device_id}.commands.{tier}")
}
