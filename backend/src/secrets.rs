//! C-1: load sensitive values from env or a mounted secrets directory (Vault Agent / K8s CSI).
//! Prefer `SECRET_DIR=/var/run/secrets/platform` with files named like `MASTER_KEY_B64`.

use std::env;
use std::path::PathBuf;

use crate::error::{ApiError, AppResult};

/// Resolve a secret: `SECRET_DIR/<name>` file wins, else process environment.
pub fn load_secret(name: &str) -> AppResult<String> {
    if let Ok(dir) = env::var("SECRET_DIR") {
        let path = PathBuf::from(dir).join(name);
        if path.is_file() {
            let raw = std::fs::read_to_string(&path)
                .map_err(|e| ApiError::Config(format!("read secret {name}: {e}")))?;
            return Ok(raw.trim().to_string());
        }
    }
    env::var(name).map_err(|_| ApiError::Config(format!("{name} is required (env or SECRET_DIR)")))
}

pub fn load_secret_optional(name: &str) -> Option<String> {
    load_secret(name).ok()
}
