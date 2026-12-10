use serde::{Deserialize, Serialize};
use crate::error::{ApiError, AppResult};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Admin,
    Operator,
    Auditor,
    /// C-18: emergency role that can act without MFA when explicitly asserted.
    /// Every use must be audited as break_glass.*; never grant for routine ops.
    BreakGlass,
}

impl Role {
    pub fn from_str(s: &str) -> AppResult<Self> {
        match s.to_lowercase().as_str() {
            "admin" => Ok(Role::Admin),
            "operator" => Ok(Role::Operator),
            "auditor" => Ok(Role::Auditor),
            "break_glass" | "breakglass" => Ok(Role::BreakGlass),
            _ => Err(ApiError::Forbidden(format!("unknown role: {s}"))),
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            Role::Admin => "admin",
            Role::Operator => "operator",
            Role::Auditor => "auditor",
            Role::BreakGlass => "break_glass",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Permission {
    ManageOperators,
    ManageDevices,
    DispatchTasks,
    ReadAudit,
    ManageDeadman,
    AccessLoot,
    /// Wipe-on-revoke and other commands that destroy device data. Admin + break-glass.
    DestructiveCommands,
    /// Opening the live operator stream.
    LiveStreams,
    /// Explicit break-glass actions (logged differently).
    BreakGlassAct,
}

pub fn check_permission(role: &Role, perm: Permission) -> AppResult<()> {
    let allowed = match role {
        Role::Admin => true,
        Role::BreakGlass => matches!(
            perm,
            Permission::ManageDevices
                | Permission::DispatchTasks
                | Permission::DestructiveCommands
                | Permission::ManageDeadman
                | Permission::AccessLoot
                | Permission::LiveStreams
                | Permission::ReadAudit
                | Permission::BreakGlassAct
        ),
        Role::Operator => matches!(
            perm,
            Permission::ManageDevices
                | Permission::DispatchTasks
                | Permission::ReadAudit
                | Permission::AccessLoot
                | Permission::LiveStreams
        ),
        Role::Auditor => matches!(perm, Permission::ReadAudit),
    };

    if allowed {
        Ok(())
    } else {
        Err(ApiError::Forbidden("insufficient role permissions".into()))
    }
}
