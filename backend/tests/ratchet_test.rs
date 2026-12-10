use platform_backend::crypto::ratchet::DoubleRatchet;

#[test]
fn test_double_ratchet_encrypt_decrypt_sequence() {
    let shared_root = [77_u8; 32];
    let mut sender = DoubleRatchet::init(shared_root);
    let mut receiver = DoubleRatchet::init_device(shared_root);

    for idx in 0..10 {
        let msg = format!("command-envelope-{idx}").into_bytes();
        let ct = sender.encrypt(&msg, b"aad").unwrap();
        let pt = receiver.decrypt(&ct, b"aad").unwrap();
        assert_eq!(pt, msg);
    }
}
