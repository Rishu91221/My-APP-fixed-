//! Device confirmation_token format: "<unix_ts>:<hex hmac>"
use hmac::{Hmac, Mac};
use sha2::Sha256;

type HmacSha256 = Hmac<Sha256>;

fn mint(key: &[u8], capability: &str, ts: u64) -> String {
    let mut mac = HmacSha256::new_from_slice(key).unwrap();
    mac.update(format!("confirm|{capability}|{ts}").as_bytes());
    format!("{ts}:{}", hex::encode(mac.finalize().into_bytes()))
}

fn verify(key: &[u8], capability: &str, token: &str, now: u64, max_age: u64) -> bool {
    let parts: Vec<_> = token.splitn(2, ':').collect();
    if parts.len() != 2 {
        return false;
    }
    let ts: u64 = match parts[0].parse() {
        Ok(t) => t,
        Err(_) => return false,
    };
    if now + 60 < ts || now.saturating_sub(ts) > max_age {
        return false;
    }
    let expected = mint(key, capability, ts);
    expected == token
}

#[test]
fn confirmation_token_roundtrip() {
    let key = [9u8; 32];
    let ts = 1_700_000_000u64;
    let token = mint(&key, "wipe", ts);
    assert!(verify(&key, "wipe", &token, ts, 300));
    assert!(!verify(&key, "shell", &token, ts, 300));
    assert!(!verify(&key, "wipe", &token, ts + 400, 300));
}
