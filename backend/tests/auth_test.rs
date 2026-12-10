use platform_backend::auth::mfa::{generate_totp_code, verify_totp};
use platform_backend::auth::rbac::{check_permission, Permission, Role};
use platform_backend::auth::session::{issue_jwt, verify_jwt};
use uuid::Uuid;

#[test]
fn test_rbac_permissions() {
    assert!(check_permission(&Role::Admin, Permission::ManageOperators).is_ok());
    assert!(check_permission(&Role::Operator, Permission::DispatchTasks).is_ok());
    assert!(check_permission(&Role::Operator, Permission::ManageOperators).is_err());
    assert!(check_permission(&Role::Auditor, Permission::ReadAudit).is_ok());
    assert!(check_permission(&Role::Auditor, Permission::AccessLoot).is_err());
}

#[test]
fn test_totp_generation_and_verification() {
    let secret = b"12345678901234567890";
    let code = generate_totp_code(secret, 30, 0);
    assert_eq!(code.len(), 6);
    assert!(verify_totp(secret, &code));
    assert!(!verify_totp(secret, "000000"));
}

#[test]
fn test_jwt_issue_and_verify() {
    let key = [7_u8; 32];
    let op_id = Uuid::new_v4();
    let token = issue_jwt(&key, op_id, "admin@example.com", "admin", true, 3600).unwrap();
    let claims = verify_jwt(&key, &token).unwrap();
    assert_eq!(claims.sub, op_id.to_string());
    assert_eq!(claims.email, "admin@example.com");
    assert!(claims.mfa);
}
