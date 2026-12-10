#![no_main]
use libfuzzer_sys::fuzz_target;

fuzz_target!(|data: &[u8]| {
    // I-1 / I-3: never panic on arbitrary JSON text / bytes
    if let Ok(s) = std::str::from_utf8(data) {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(s) {
            let _ = platform_backend::audit::canonical_json(&v);
        }
    }
    // also try as base64-ish chunks
    let _ = hex::encode(data);
});
