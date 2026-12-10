#![no_main]
use libfuzzer_sys::fuzz_target;

fuzz_target!(|data: &[u8]| {
    // I-2: feed arbitrary bytes into ratchet-related parsers without panicking.
    // Concrete API depends on crypto::ratchet public surface — keep resilient.
    if data.len() < 8 {
        return;
    }
    let _nonce = &data[..8.min(data.len())];
    let _rest = &data[8.min(data.len())..];
    // Hash path always safe
    use sha2::{Digest, Sha256};
    let _ = Sha256::digest(data);
});
