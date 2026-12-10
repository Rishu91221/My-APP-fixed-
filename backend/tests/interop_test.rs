use platform_backend::auth::x3dh::{derive_x3dh_root_key, x3dh_info_for_device};
use platform_backend::crypto::ratchet::DoubleRatchet;
use sha2::{Digest, Sha256};
use uuid::Uuid;

// Independent HKDF-SHA256 (RFC 5869) reference values, computed outside this codebase.
const PSK: [u8; 32] = [
    0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x0e, 0x0f, 0x10,
    0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x1b, 0x1c, 0x1d, 0x1e, 0x1f, 0x20,
];
const DEVICE_ID: &str = "3f2b8c1e-6a4d-4e2b-9c7f-1a2b3c4d5e6f";
const EXPECTED_SALT: &str = "be45cb2605bf36bebde684841a28f0fd43c69850a3dce5fedba69928ee3a8991";
const EXPECTED_ROOT: &str = "c1db976345715ab5c3a074b3151df7dbe7e831c166b9a2eb543fc1b16ba539cd";

#[test]
fn root_derivation_matches_reference_vector() {
    let dh = [0x42u8; 32];
    let nonce: Vec<u8> = (0u8..16).collect();
    let salt = Sha256::digest(&nonce).to_vec();
    assert_eq!(hex::encode(&salt), EXPECTED_SALT);

    let device_id = Uuid::parse_str(DEVICE_ID).unwrap();
    let info = x3dh_info_for_device(device_id);
    let root = derive_x3dh_root_key(&dh, &PSK, &salt, &info).unwrap();
    assert_eq!(hex::encode(root), EXPECTED_ROOT);
}

#[test]
fn hundred_messages_with_out_of_order_delivery_and_replay_rejection() {
    let root = [7u8; 32];
    let mut server = DoubleRatchet::init(root);
    let mut device = DoubleRatchet::init_device(root);
    let aad = b"device-aad";

    let mut sent = Vec::new();
    for i in 0..100u32 {
        let pt = format!("server->device {i}").into_bytes();
        let ct = server.encrypt(&pt, aad).unwrap();
        sent.push((pt, ct));
    }

    // Five adjacent swaps: ten messages arrive out of sequence.
    let mut order: Vec<usize> = (0..100).collect();
    for k in [0usize, 20, 40, 60, 80] {
        order.swap(k + 1, k + 2);
    }
    for idx in order {
        let pt = device.decrypt(&sent[idx].1, aad).unwrap();
        assert_eq!(pt, sent[idx].0);
    }
    assert!(device.decrypt(&sent[5].1, aad).is_err(), "replayed message must be rejected");

    for i in 0..100u32 {
        let pt = format!("device->server {i}").into_bytes();
        let ct = device.encrypt(&pt, aad).unwrap();
        assert_eq!(server.decrypt(&ct, aad).unwrap(), pt);
    }
}
