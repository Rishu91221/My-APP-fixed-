use platform_backend::crypto::hmac_auth::compute_canonical_hmac;

// Reference vector computed from the canonical layout METHOD \n path \n ts \n nonce \n body,
// which the Android DeviceAuth.signRequest produces byte-for-byte.
#[test]
fn canonical_hmac_matches_android_reference() {
    let key: Vec<u8> = (0u8..32).collect();
    let sig = compute_canonical_hmac(&key, "post", "/api/v1/poll", "1700000000", "abc", br#"{"x":1}"#);
    assert_eq!(sig, "87731dd5d3963952b49737233d6f41e8a3bf6e73486e03d9c0ba24edea91c5ea");
}
