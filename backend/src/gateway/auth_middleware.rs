use async_trait::async_trait;
use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use std::sync::Arc;

use crate::auth::session::{is_jwt_revoked, verify_jwt, Claims};
use crate::error::ApiError;
use crate::state::AppState;

pub struct AuthenticatedOperator(pub Claims);

#[async_trait]
impl FromRequestParts<Arc<AppState>> for AuthenticatedOperator {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &Arc<AppState>,
    ) -> Result<Self, Self::Rejection> {
        let auth_header = parts
            .headers
            .get(axum::http::header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .ok_or_else(|| ApiError::Unauthorized("missing authorization token".into()))?;

        let token = auth_header
            .strip_prefix("Bearer ")
            .ok_or_else(|| ApiError::Unauthorized("expected Bearer token".into()))?
            .trim();

        let mut claims = verify_jwt(&state.config.jwt_signing_key, token)?;
        let mut redis_conn = state.redis.clone();
        if is_jwt_revoked(&mut redis_conn, &claims.jti).await? {
            return Err(ApiError::Unauthorized("token has been revoked".into()));
        }

        // Role and account status come from the database on every request, not from the token,
        // so a downgrade or a disabled account takes effect immediately.
        let op_id: uuid::Uuid = claims
            .sub
            .parse()
            .map_err(|_| ApiError::Unauthorized("invalid subject uuid".into()))?;
        let row = sqlx::query("SELECT role, active FROM operators WHERE id = $1")
            .bind(op_id)
            .fetch_optional(&state.db)
            .await?
            .ok_or_else(|| ApiError::Unauthorized("operator no longer exists".into()))?;
        let active: bool = sqlx::Row::get(&row, "active");
        if !active {
            return Err(ApiError::Forbidden("operator account disabled".into()));
        }
        claims.role = sqlx::Row::get(&row, "role");

        Ok(AuthenticatedOperator(claims))
    }
}
