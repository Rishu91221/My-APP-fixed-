use serde_json::json;
use uuid::Uuid;

use platform_backend::task::composer::build_command_envelope;
use platform_backend::task::priority::{classify_priority, nats_subject_for_device, PriorityTier};
use platform_backend::task::TaskState;

#[test]
fn test_task_state_transitions() {
    assert!(TaskState::validate_transition("queued", &TaskState::Leased).is_ok());
    assert!(TaskState::validate_transition("leased", &TaskState::Completed).is_ok());
    assert!(TaskState::validate_transition("leased", &TaskState::Queued).is_ok());
    assert!(TaskState::validate_transition("queued", &TaskState::Completed).is_err());
}

#[test]
fn test_envelope_and_priority_routing() {
    let task_id = Uuid::new_v4();
    let dev_id = Uuid::new_v4();
    let env = build_command_envelope(task_id, "device.telemetry.collect", 9, json!({ "interval": 30 }));
    assert_eq!(env.task_id, task_id);
    assert_eq!(env.priority, 9);
    assert_eq!(classify_priority(9), PriorityTier::High);
    assert_eq!(classify_priority(5), PriorityTier::Normal);
    assert_eq!(classify_priority(2), PriorityTier::Low);
    assert!(nats_subject_for_device(dev_id, 9).ends_with(".high"));
}
