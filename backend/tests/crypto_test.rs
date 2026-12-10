use platform_backend::auth::x3dh::{compute_dh_shared, derive_x3dh_root_key, generate_x25519_keypair};
use platform_backend::crypto::dek::{unwrap_key, wrap_key};

#[test]
fn test_dek_envelope_roundtrip() {
    let master_key = [42_u8; 32];
    let secret_payload = b"sensitive-device-hmac-key-material-32b";
    let wrapped = wrap_key(&master_key, secret_payload).unwrap();
    let unwrapped = unwrap_key(&master_key, &wrapped).unwrap();
    assert_eq!(unwrapped, secret_payload);

    let wrong_master = [99_u8; 32];
    assert!(unwrap_key(&wrong_master, &wrapped).is_err());
}

#[test]
fn test_x3dh_shared_root_agreement() {
    let (client_priv, client_pub) = generate_x25519_keypair();
    let (server_priv, server_pub) = generate_x25519_keypair();

    let dh_client = compute_dh_shared(&client_priv, &server_pub);
    let dh_server = compute_dh_shared(&server_priv, &client_pub);
    assert_eq!(dh_client, dh_server);

    let psk = [11_u8; 32];
    let dev_id = uuid::Uuid::new_v4();
    let root_client = derive_x3dh_root_key(&dh_client, &psk, dev_id.as_bytes(), b"c2-x3dh-v1").unwrap();
    let root_server = derive_x3dh_root_key(&dh_server, &psk, dev_id.as_bytes(), b"c2-x3dh-v1").unwrap();
    assert_eq!(root_client, root_server);
}
