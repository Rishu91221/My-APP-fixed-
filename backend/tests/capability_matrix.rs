//! 12.7: policy-layer regression matrix for (role, capability) dispatch.
//! Covers the RBAC decision and allowlist membership that create_task applies before any HTTP handling.
//! The end-to-end HTTP status matrix (403/202/400) needs the database harness and is tracked separately.

use platform_backend::auth::rbac::{check_permission, Permission, Role};
use platform_backend::gateway::operator_routes::{CAPABILITY_ALLOWLIST, DESTRUCTIVE_CAPABILITIES};

/// Mirrors create_task: an allowlisted capability needs DispatchTasks, and a destructive one also needs DestructiveCommands.
fn dispatch_allowed(role: &Role, capability: &str) -> bool {
    if !CAPABILITY_ALLOWLIST.contains(&capability) {
        return false;
    }
    if check_permission(role, Permission::DispatchTasks).is_err() {
        return false;
    }
    if DESTRUCTIVE_CAPABILITIES.contains(&capability) {
        return check_permission(role, Permission::DestructiveCommands).is_ok();
    }
    true
}

#[test]
fn operator_cannot_dispatch_root_shell() {
    assert!(!dispatch_allowed(&Role::Operator, "root_shell"));
}

#[test]
fn admin_can_dispatch_root_shell() {
    assert!(dispatch_allowed(&Role::Admin, "root_shell"));
}

#[test]
fn operator_can_dispatch_camera_capture() {
    assert!(dispatch_allowed(&Role::Operator, "camera_capture"));
}

#[test]
fn auditor_cannot_dispatch_anything() {
    for cap in CAPABILITY_ALLOWLIST {
        assert!(!dispatch_allowed(&Role::Auditor, cap), "auditor allowed {cap}");
    }
}

#[test]
fn unknown_capability_is_rejected_for_every_role() {
    for role in [Role::Admin, Role::Operator, Role::Auditor] {
        assert!(!dispatch_allowed(&role, "sys.info"));
        assert!(!dispatch_allowed(&role, "wipe_data"));
    }
}

#[test]
fn every_destructive_capability_is_allowlisted() {
    for cap in DESTRUCTIVE_CAPABILITIES {
        assert!(CAPABILITY_ALLOWLIST.contains(cap), "{cap} is destructive but not allowlisted");
    }
}


#[test]
fn break_glass_can_dispatch_root_shell() {
    assert!(dispatch_allowed(&Role::BreakGlass, "root_shell"));
}

#[test]
fn break_glass_cannot_unknown() {
    assert!(!dispatch_allowed(&Role::BreakGlass, "sys.info"));
}


#[test]
fn file_delete_is_destructive() {
    assert!(DESTRUCTIVE_CAPABILITIES.contains(&"file_delete"));
    assert!(!dispatch_allowed(&Role::Operator, "file_delete"));
    assert!(dispatch_allowed(&Role::Admin, "file_delete"));
}
