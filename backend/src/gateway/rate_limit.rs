use chrono::Utc;
use redis::AsyncCommands;
use uuid::Uuid;

use crate::error::{ApiError, AppResult};
use crate::state::AppState;

pub async fn check_sliding_window_rate_limit(
    state: &AppState,
    bucket_key: &str,
    max_requests: usize,
    window_seconds: i64,
) -> AppResult<()> {
    let mut conn = state.redis.clone();
    let now_ms = Utc::now().timestamp_millis();
    let cutoff_ms = now_ms - (window_seconds * 1000);
    let redis_key = format!("rate:{bucket_key}");
    let member = format!("{now_ms}:{}", Uuid::new_v4());

    let _: () = redis::pipe()
        .cmd("ZREMRANGEBYSCORE")
        .arg(&redis_key)
        .arg(0)
        .arg(cutoff_ms)
        .cmd("ZADD")
        .arg(&redis_key)
        .arg(now_ms)
        .arg(&member)
        .cmd("EXPIRE")
        .arg(&redis_key)
        .arg((window_seconds + 5).max(10))
        .query_async(&mut conn)
        .await?;

    let count: usize = conn.zcard(&redis_key).await?;
    if count > max_requests {
        return Err(ApiError::RateLimited);
    }
    Ok(())
}
