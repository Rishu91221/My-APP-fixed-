use hmac::{Hmac, Mac};
use sha1::Sha1;
use std::time::{SystemTime, UNIX_EPOCH};

type HmacSha1 = Hmac<Sha1>;

pub fn generate_totp_code(secret_bytes: &[u8], time_step_sec: u64, offset_steps: i64) -> String {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    let counter = ((now / time_step_sec as i64) + offset_steps).max(0) as u64;
    let msg = counter.to_be_bytes();

    let mut mac = HmacSha1::new_from_slice(secret_bytes).expect("HMAC accepts any key length");
    mac.update(&msg);
    let result = mac.finalize().into_bytes();

    let offset = (result[result.len() - 1] & 0x0f) as usize;
    let binary: u32 = (((result[offset] & 0x7f) as u32) << 24)
        | (((result[offset + 1] & 0xff) as u32) << 16)
        | (((result[offset + 2] & 0xff) as u32) << 8)
        | ((result[offset + 3] & 0xff) as u32);
    let otp = binary % 1_000_000;
    format!("{otp:06}")
}

/// Returns the 30-second step that the code matched (drift of -1..=1 allowed), or None.
/// The caller records the step so the same code cannot be used twice.
pub fn matched_totp_step(secret_bytes: &[u8], code: &str) -> Option<i64> {
    let trimmed = code.trim();
    if trimmed.len() != 6 || !trimmed.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .ok()?
        .as_secs() as i64;
    let base = now / 30;
    for drift in -1..=1i64 {
        if generate_totp_code(secret_bytes, 30, drift) == trimmed {
            return Some(base + drift);
        }
    }
    None
}

pub fn verify_totp(secret_bytes: &[u8], code: &str) -> bool {
    matched_totp_step(secret_bytes, code).is_some()
}

/// RFC 4648 base32 without padding. Authenticator apps need this form of the secret.
pub fn base32_no_pad(bytes: &[u8]) -> String {
    const ALPHABET: &[u8; 32] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let mut out = String::new();
    let mut buffer: u32 = 0;
    let mut bits: u32 = 0;
    for &b in bytes {
        buffer = (buffer << 8) | b as u32;
        bits += 8;
        while bits >= 5 {
            bits -= 5;
            out.push(ALPHABET[((buffer >> bits) & 31) as usize] as char);
        }
    }
    if bits > 0 {
        out.push(ALPHABET[((buffer << (5 - bits)) & 31) as usize] as char);
    }
    out
}
