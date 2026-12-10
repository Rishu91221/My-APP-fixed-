pub mod destruct;
pub mod heartbeat;

use rand::{rngs::OsRng, RngCore};
use sha2::{Digest, Sha256};
use sqlx::{PgPool, Row};

use crate::crypto::dek;
use crate::error::{ApiError, AppResult};

fn gf_add(a: u8, b: u8) -> u8 {
    a ^ b
}

fn gf_mul(mut a: u8, mut b: u8) -> u8 {
    let mut p = 0_u8;
    for _ in 0..8 {
        if (b & 1) != 0 {
            p ^= a;
        }
        let carry = (a & 0x80) != 0;
        a <<= 1;
        if carry {
            a ^= 0x1b;
        }
        b >>= 1;
    }
    p
}

fn gf_pow(base: u8, mut exp: u8) -> u8 {
    let mut result = 1_u8;
    let mut b = base;
    while exp > 0 {
        if (exp & 1) != 0 {
            result = gf_mul(result, b);
        }
        b = gf_mul(b, b);
        exp >>= 1;
    }
    result
}

fn gf_inv(a: u8) -> u8 {
    gf_pow(a, 254)
}

pub fn split_secret(secret: &[u8], threshold: usize, total_shares: usize) -> AppResult<Vec<String>> {
    if threshold < 2 || total_shares < threshold || total_shares > 250 {
        return Err(ApiError::BadRequest(
            "invalid shamir threshold or share count".into(),
        ));
    }

    let mut share_bytes: Vec<Vec<u8>> = (1..=total_shares as u8)
        .map(|x| vec![x])
        .collect();

    for &byte_val in secret {
        let mut coeffs = vec![0_u8; threshold];
        coeffs[0] = byte_val;
        OsRng.fill_bytes(&mut coeffs[1..]);

        for s_idx in 0..total_shares {
            let x = (s_idx + 1) as u8;
            let mut y = 0_u8;
            let mut x_pow = 1_u8;
            for c in &coeffs {
                y = gf_add(y, gf_mul(*c, x_pow));
                x_pow = gf_mul(x_pow, x);
            }
            share_bytes[s_idx].push(y);
        }
    }

    Ok(share_bytes
        .into_iter()
        .map(|bytes| {
            let x = bytes[0];
            format!("{x:02x}:{}", hex::encode(&bytes[1..]))
        })
        .collect())
}

pub fn combine_shares(shares: &[String]) -> AppResult<Vec<u8>> {
    if shares.len() < 2 {
        return Err(ApiError::BadRequest("at least 2 shares required".into()));
    }

    let mut parsed: Vec<(u8, Vec<u8>)> = Vec::with_capacity(shares.len());
    for s in shares {
        let parts: Vec<&str> = s.trim().split(':').collect();
        if parts.len() != 2 {
            return Err(ApiError::BadRequest("malformed share string".into()));
        }
        let x_bytes = hex::decode(parts[0]).map_err(|_| ApiError::BadRequest("bad share id".into()))?;
        if x_bytes.len() != 1 || x_bytes[0] == 0 {
            return Err(ApiError::BadRequest("invalid share x coordinate".into()));
        }
        let y_bytes = hex::decode(parts[1]).map_err(|_| ApiError::BadRequest("bad share hex".into()))?;
        parsed.push((x_bytes[0], y_bytes));
    }

    let secret_len = parsed[0].1.len();
    for (_, y) in &parsed {
        if y.len() != secret_len {
            return Err(ApiError::BadRequest("mismatched share lengths".into()));
        }
    }

    let mut reconstructed = vec![0_u8; secret_len];
    for byte_pos in 0..secret_len {
        let mut val = 0_u8;
        for i in 0..parsed.len() {
            let xi = parsed[i].0;
            let yi = parsed[i].1[byte_pos];
            let mut num = 1_u8;
            let mut den = 1_u8;
            for j in 0..parsed.len() {
                if i == j {
                    continue;
                }
                let xj = parsed[j].0;
                num = gf_mul(num, xj);
                den = gf_mul(den, gf_add(xi, xj));
            }
            let lagrange = gf_mul(num, gf_inv(den));
            val = gf_add(val, gf_mul(yi, lagrange));
        }
        reconstructed[byte_pos] = val;
    }

    Ok(reconstructed)
}

pub async fn arm_deadman_switch(
    pool: &PgPool,
    master_key: &[u8; 32],
    threshold: i32,
    total_shares: i32,
    heartbeat_interval_sec: i64,
) -> AppResult<usize> {
    let mut secret = [0_u8; 32];
    OsRng.fill_bytes(&mut secret);

    let shares = split_secret(&secret, threshold as usize, total_shares as usize)?;
    let digest = hex::encode(Sha256::digest(&secret));

    // One wrapped row per holder, each under the master key. The arm response carries only the count.
    let mut wrapped_rows = Vec::with_capacity(shares.len());
    for share in &shares {
        wrapped_rows.push(dek::wrap_key(master_key, share.as_bytes())?);
    }

    let mut tx = pool.begin().await?;
    sqlx::query("DELETE FROM deadman_share_holders").execute(&mut *tx).await?;
    for (idx, wrapped) in wrapped_rows.iter().enumerate() {
        sqlx::query(
            "INSERT INTO deadman_share_holders (share_index, holder_label, wrapped_share) VALUES ($1, $2, $3)",
        )
        .bind(idx as i32 + 1)
        .bind(format!("holder-{}", idx + 1))
        .bind(wrapped)
        .execute(&mut *tx)
        .await?;
    }
    sqlx::query(
        r#"
        UPDATE deadman_state
        SET armed = TRUE,
            triggered = FALSE,
            threshold = $1,
            total_shares = $2,
            secret_sha256 = $3,
            shares_enc = NULL,
            shares_exported = FALSE,
            heartbeat_interval_sec = $4,
            last_heartbeat_at = NOW(),
            updated_at = NOW()
        WHERE id = 1
        "#,
    )
    .bind(threshold)
    .bind(total_shares)
    .bind(&digest)
    .bind(heartbeat_interval_sec)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;

    Ok(shares.len())
}

/// One-time export of the shares from the most recent arm, for distribution to holders out of band.
/// A second export for the same arming is refused.
pub async fn export_arm_shares(pool: &PgPool, master_key: &[u8; 32]) -> AppResult<Vec<String>> {
    let mut tx = pool.begin().await?;
    let state = sqlx::query("SELECT armed, shares_exported FROM deadman_state WHERE id = 1 FOR UPDATE")
        .fetch_one(&mut *tx)
        .await?;
    if !state.get::<bool, _>("armed") {
        return Err(ApiError::BadRequest("deadman switch is not armed".into()));
    }
    if state.get::<bool, _>("shares_exported") {
        return Err(ApiError::BadRequest("shares were already exported for this arming".into()));
    }

    let rows = sqlx::query("SELECT wrapped_share FROM deadman_share_holders ORDER BY share_index")
        .fetch_all(&mut *tx)
        .await?;
    let mut shares = Vec::with_capacity(rows.len());
    for row in rows {
        let wrapped: Vec<u8> = row.get("wrapped_share");
        let plain = dek::unwrap_key(master_key, &wrapped)?;
        shares.push(
            String::from_utf8(plain).map_err(|_| ApiError::Internal("stored share is not utf-8".into()))?,
        );
    }

    sqlx::query("UPDATE deadman_state SET shares_exported = TRUE WHERE id = 1")
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(shares)
}

pub async fn record_heartbeat(pool: &PgPool) -> AppResult<()> {
    sqlx::query("UPDATE deadman_state SET last_heartbeat_at = NOW(), updated_at = NOW() WHERE id = 1")
        .execute(pool)
        .await?;
    Ok(())
}

/// True when the supplied shares reconstruct the armed secret. Refuses fewer shares than the threshold.
async fn verify_quorum(pool: &PgPool, shares: &[String]) -> AppResult<bool> {
    let row = sqlx::query("SELECT secret_sha256, threshold FROM deadman_state WHERE id = 1")
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| ApiError::NotFound("deadman state missing".into()))?;
    let expected_sha: String = row.get("secret_sha256");
    let threshold: i32 = row.get("threshold");
    if expected_sha.is_empty() {
        return Err(ApiError::BadRequest("no secret is armed".into()));
    }
    if shares.len() < threshold as usize {
        return Err(ApiError::BadRequest(format!("{threshold} shares required")));
    }

    let reconstructed = combine_shares(shares)?;
    Ok(hex::encode(Sha256::digest(&reconstructed)) == expected_sha)
}

/// Removes all arm material: the digest, any legacy shares blob, and every holder row. Part of the caller's transaction.
async fn clear_arm_material(tx: &mut sqlx::Transaction<'_, sqlx::Postgres>) -> AppResult<()> {
    sqlx::query("DELETE FROM deadman_share_holders").execute(&mut **tx).await?;
    sqlx::query(
        "UPDATE deadman_state SET secret_sha256 = '', shares_enc = NULL, shares_exported = FALSE, updated_at = NOW() WHERE id = 1",
    )
    .execute(&mut **tx)
    .await?;
    Ok(())
}

pub async fn disarm_with_shares(pool: &PgPool, shares: &[String]) -> AppResult<bool> {
    let armed = sqlx::query_scalar::<_, bool>("SELECT armed FROM deadman_state WHERE id = 1")
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| ApiError::NotFound("deadman state missing".into()))?;
    if !armed {
        return Err(ApiError::BadRequest("deadman switch is not armed".into()));
    }
    if !verify_quorum(pool, shares).await? {
        return Ok(false);
    }

    let mut tx = pool.begin().await?;
    sqlx::query("UPDATE deadman_state SET armed = FALSE, updated_at = NOW() WHERE id = 1")
        .execute(&mut *tx)
        .await?;
    clear_arm_material(&mut tx).await?;
    tx.commit().await?;
    Ok(true)
}

pub async fn recover_with_shares(pool: &PgPool, shares: &[String]) -> AppResult<bool> {
    if !verify_quorum(pool, shares).await? {
        return Ok(false);
    }

    let mut tx = pool.begin().await?;
    sqlx::query(
        r#"
        UPDATE deadman_state
        SET armed = FALSE,
            triggered = FALSE,
            last_heartbeat_at = NOW(),
            updated_at = NOW()
        WHERE id = 1
        "#,
    )
    .execute(&mut *tx)
    .await?;
    clear_arm_material(&mut tx).await?;
    tx.commit().await?;
    Ok(true)
}
