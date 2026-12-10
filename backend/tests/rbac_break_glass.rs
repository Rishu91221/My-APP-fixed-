use platform_backend::auth::rbac::{check_permission, Permission, Role};

#[test]
fn break_glass_can_destructive_without_being_admin() {
    assert!(check_permission(&Role::BreakGlass, Permission::DestructiveCommands).is_ok());
    assert!(check_permission(&Role::BreakGlass, Permission::DispatchTasks).is_ok());
    assert!(check_permission(&Role::BreakGlass, Permission::ManageOperators).is_err());
}

#[test]
fn break_glass_role_parses() {
    assert_eq!(Role::from_str("break_glass").unwrap(), Role::BreakGlass);
    assert_eq!(Role::from_str("breakglass").unwrap(), Role::BreakGlass);
}

#[test]
fn operator_still_blocked_from_destructive() {
    assert!(check_permission(&Role::Operator, Permission::DestructiveCommands).is_err());
}
