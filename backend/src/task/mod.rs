pub mod composer;
pub mod expiry;
pub mod lease;
pub mod priority;
pub mod results;

use serde::{Deserialize, Serialize};
use crate::error::{ApiError, AppResult};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TaskState {
    Queued,
    Leased,
    Completed,
    Expired,
    Failed,
    Cancelled,
}

impl TaskState {
    pub fn as_str(&self) -> &'static str {
        match self {
            TaskState::Queued => "queued",
            TaskState::Leased => "leased",
            TaskState::Completed => "completed",
            TaskState::Expired => "expired",
            TaskState::Failed => "failed",
            TaskState::Cancelled => "cancelled",
        }
    }

    pub fn validate_transition(from: &str, to: &TaskState) -> AppResult<()> {
        let valid = match (from, to) {
            ("queued", TaskState::Leased) => true,
            ("leased", TaskState::Completed) => true,
            ("leased", TaskState::Queued) => true,
            ("leased", TaskState::Expired) => true,
            ("leased", TaskState::Failed) => true,
            ("queued", TaskState::Cancelled) => true,
            ("leased", TaskState::Cancelled) => true,
            _ => false,
        };
        if valid {
            Ok(())
        } else {
            Err(ApiError::BadRequest(format!(
                "invalid task state transition from '{from}' to '{}'",
                to.as_str()
            )))
        }
    }
}
