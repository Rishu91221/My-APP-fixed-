//! Play Integrity verification hook.
//! When PLAY_INTEGRITY_ENABLED=1, a non-empty token is required and optionally
//! verified against Google's API if PLAY_INTEGRITY_PACKAGE_NAME + service account are set.

use serde_json::{json, Value};
use tracing::warn;

use crate::error::{ApiError, AppResult};

#[derive(Debug, Clone)]
pub struct IntegrityVerdict {
    pub attested: bool,
    pub reason: &'static str,
    pub details: Value,
}

/// Verify local agent signals + optional Play Integrity token.
pub async fn evaluate(
    rooted: bool,
    emulator: bool,
    debugger: bool,
    signature_ok: bool,
    play_token: &str,
) -> AppResult<IntegrityVerdict> {
    let compromised = rooted || emulator || debugger || !signature_ok;
    if compromised {
        return Ok(IntegrityVerdict {
            attested: false,
            reason: "integrity_failed",
            details: json!({
                "rooted": rooted,
                "emulator": emulator,
                "debugger": debugger,
                "signature_ok": signature_ok,
            }),
        });
    }

    let play_required = std::env::var("PLAY_INTEGRITY_ENABLED").ok().as_deref() == Some("1");
    if !play_required {
        return Ok(IntegrityVerdict {
            attested: true,
            reason: "ok_local",
            details: json!({ "play_required": false }),
        });
    }

    if play_token.is_empty() {
        return Ok(IntegrityVerdict {
            attested: false,
            reason: "play_integrity_missing",
            details: json!({ "play_required": true }),
        });
    }

    if let Ok(package) = std::env::var("PLAY_INTEGRITY_PACKAGE_NAME") {
        match verify_token_with_google(play_token, &package).await {
            Ok(true) => {
                return Ok(IntegrityVerdict {
                    attested: true,
                    reason: "ok_play",
                    details: json!({ "package": package, "remote": true }),
                });
            }
            Ok(false) => {
                return Ok(IntegrityVerdict {
                    attested: false,
                    reason: "play_integrity_rejected",
                    details: json!({ "package": package, "remote": true }),
                });
            }
            Err(e) => {
                warn!("Play Integrity remote verify error: {e}");
                return Ok(IntegrityVerdict {
                    attested: false,
                    reason: "play_integrity_verify_error",
                    details: json!({ "error": e.to_string() }),
                });
            }
        }
    }

    Ok(IntegrityVerdict {
        attested: true,
        reason: "ok_play_token_present",
        details: json!({ "play_required": true, "remote": false }),
    })
}

async fn verify_token_with_google(token: &str, package_name: &str) -> Result<bool, ApiError> {
    let api_key = std::env::var("PLAY_INTEGRITY_API_KEY").unwrap_or_default();
    if api_key.is_empty() {
        return Err(ApiError::Config(
            "PLAY_INTEGRITY_API_KEY required for remote verify".into(),
        ));
    }
    let url = format!(
        "https://playintegrity.googleapis.com/v1/{}:decodeIntegrityToken?key={}",
        package_name, api_key
    );
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| ApiError::Internal(e.to_string()))?;
    let resp = client
        .post(&url)
        .json(&json!({ "integrity_token": token }))
        .send()
        .await
        .map_err(|e| ApiError::ServiceUnavailable(format!("play integrity: {e}")))?;
    if !resp.status().is_success() {
        return Ok(false);
    }
    let body: Value = resp
        .json()
        .await
        .map_err(|e| ApiError::Internal(e.to_string()))?;
    if body.get("error").is_some() {
        return Ok(false);
    }
    Ok(body.get("tokenPayloadExternal").is_some())
}