use chrono::{Duration, Utc};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use redis::AsyncCommands;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{ApiError, AppResult};

/// Tokens are only accepted for this audience and issuer. Dashboard tokens cannot be replayed
/// against other services that share the signing key.
pub const JWT_AUDIENCE: &str = "operator-console";
pub const JWT_ISSUER: &str = "platform-backend";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Claims {
    pub sub: String,
    pub email: String,
    pub role: String,
    pub mfa: bool,
    pub exp: usize,
    pub jti: String,
    pub aud: String,
    pub iss: String,
}

pub fn issue_jwt(
    signing_key: &[u8; 32],
    operator_id: Uuid,
    email: &str,
    role: &str,
    mfa_verified: bool,
    ttl_seconds: u64,
) -> AppResult<String> {
    let now = Utc::now();
    let exp = (now + Duration::seconds(ttl_seconds as i64)).timestamp() as usize;
    let claims = Claims {
        sub: operator_id.to_string(),
        email: email.to_string(),
        role: role.to_string(),
        mfa: mfa_verified,
        exp,
        jti: Uuid::new_v4().to_string(),
        aud: JWT_AUDIENCE.to_string(),
        iss: JWT_ISSUER.to_string(),
    };
    encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(signing_key),
    )
    .map_err(|e| ApiError::Internal(format!("jwt encode failed: {e}")))
}

pub fn verify_jwt(signing_key: &[u8; 32], token: &str) -> AppResult<Claims> {
    let mut validation = Validation::default();
    validation.set_audience(&[JWT_AUDIENCE]);
    validation.set_issuer(&[JWT_ISSUER]);
    validation.leeway = 5;
    let token_data = decode::<Claims>(
        token,
        &DecodingKey::from_secret(signing_key),
        &validation,
    )
    .map_err(|e| ApiError::Unauthorized(format!("invalid jwt: {e}")))?;
    Ok(token_data.claims)
}

pub async fn revoke_jwt(
    redis: &mut redis::aio::ConnectionManager,
    jti: &str,
    ttl_seconds: u64,
) -> AppResult<()> {
    let key = format!("revoked:{jti}");
    let _: () = redis.set_ex(&key, "1", ttl_seconds.max(1)).await?;
    Ok(())
}

pub async fn is_jwt_revoked(
    redis: &mut redis::aio::ConnectionManager,
    jti: &str,
) -> AppResult<bool> {
    let key = format!("revoked:{jti}");
    let exists: bool = redis.exists(&key).await?;
    Ok(exists)
}

fn session_index_key(operator_id: &str) -> String {
    format!("operator_sessions:{operator_id}")
}

/// Records a token's jti in the operator's session index so every session can be revoked at once.
pub async fn register_session(
    redis: &mut redis::aio::ConnectionManager,
    operator_id: &str,
    jti: &str,
    ttl_seconds: u64,
) -> AppResult<()> {
    let index = session_index_key(operator_id);
    let _: () = redis.sadd(&index, jti).await?;
    // The index never outlives its longest-lived token.
    let _: () = redis.expire(&index, ttl_seconds.max(1) as i64).await?;
    Ok(())
}

/// Revokes every session recorded for the operator, then clears the index. Returns the count revoked.
pub async fn revoke_all_sessions(
    redis: &mut redis::aio::ConnectionManager,
    operator_id: &str,
    ttl_seconds: u64,
) -> AppResult<usize> {
    let index = session_index_key(operator_id);
    let jtis: Vec<String> = redis.smembers(&index).await?;
    for jti in &jtis {
        revoke_jwt(redis, jti, ttl_seconds).await?;
    }
    let _: () = redis.del(&index).await?;
    Ok(jtis.len())
}
