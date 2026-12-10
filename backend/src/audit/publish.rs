//! Category A — external trust anchors for merkle_anchors.
//!
//! A-4: `anchor_publish` table records every external publication.
//! A-2: RFC 3161 TimeStampReq against a configurable TSA (default FreeTSA).
//! A-3: optional HTTP cross-sign to a second host you do not control.
//! A-1: optional pending row for Bitcoin OP_RETURN (actual broadcast needs a funded wallet worker).
//! A-5: query helpers used by `verify_anchor_published`.

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use chrono::Utc;
use serde::Serialize;
use serde_json::json;
use sha2::{Digest, Sha256};
use sqlx::{PgPool, Row};
use tracing::{info, warn};

use crate::error::{ApiError, AppResult};
use crate::state::AppState;

#[derive(Debug, Clone, Serialize)]
pub struct AnchorPublishRecord {
    pub id: i64,
    pub anchor_id: i64,
    pub channel: String,
    pub external_ref: Option<String>,
    pub tx_hash_or_tsr: Option<String>,
    pub status: String,
    pub error_message: Option<String>,
    pub published_at: Option<String>,
    pub confirmed_at: Option<String>,
    pub created_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct AnchorPublishStatus {
    pub anchor_id: i64,
    pub root_hash: String,
    pub anchor_ref: Option<String>,
    pub start_seq: i64,
    pub end_seq: i64,
    pub publications: Vec<AnchorPublishRecord>,
    /// True when at least one channel is `confirmed`.
    pub externally_confirmed: bool,
}

/// After a local Merkle anchor is written, schedule external publications.
pub async fn enqueue_external_publish(
    state: &AppState,
    anchor_id: i64,
    anchor_ref: &str,
    root_hash: &str,
) -> AppResult<()> {
    // A-2 TSA
    if !state.config.tsa_url.trim().is_empty() {
        insert_pending(state, anchor_id, "tsa").await?;
    }
    // A-3 cross-sign
    if !state.config.audit_cross_sign_url.trim().is_empty() {
        insert_pending(state, anchor_id, "http_cross_sign").await?;
    }
    // A-1 Bitcoin intent (wallet worker not included — records pending for an external process)
    if state.config.audit_bitcoin_publish_enabled {
        insert_pending(state, anchor_id, "bitcoin_op_return").await?;
    }

    // Attempt immediate publish for channels we can complete in-process.
    if let Err(e) = process_pending_for_anchor(state, anchor_id, anchor_ref, root_hash).await {
        warn!(anchor_id, "external anchor publish attempt failed: {e}");
    }
    Ok(())
}

async fn insert_pending(state: &AppState, anchor_id: i64, channel: &str) -> AppResult<()> {
    sqlx::query(
        r#"
        INSERT INTO anchor_publish (anchor_id, channel, status)
        SELECT $1, $2, 'pending'
        WHERE NOT EXISTS (
            SELECT 1 FROM anchor_publish
            WHERE anchor_id = $1 AND channel = $2
              AND status IN ('pending', 'submitted', 'confirmed')
        )
        "#,
    )
    .bind(anchor_id)
    .bind(channel)
    .execute(&state.db)
    .await?;
    Ok(())
}

async fn process_pending_for_anchor(
    state: &AppState,
    anchor_id: i64,
    anchor_ref: &str,
    root_hash: &str,
) -> AppResult<()> {
    let rows = sqlx::query(
        "SELECT id, channel FROM anchor_publish WHERE anchor_id = $1 AND status = 'pending'",
    )
    .bind(anchor_id)
    .fetch_all(&state.db)
    .await?;

    for row in rows {
        let pub_id: i64 = row.get("id");
        let channel: String = row.get("channel");
        match channel.as_str() {
            "tsa" => match publish_rfc3161_tsa(&state.config.tsa_url, anchor_ref).await {
                Ok((external_ref, tsr_b64)) => {
                    mark_confirmed(state, pub_id, &external_ref, Some(&tsr_b64)).await?;
                    info!(anchor_id, "TSA timestamp token stored");
                }
                Err(e) => mark_failed(state, pub_id, &e.to_string()).await?,
            },
            "http_cross_sign" => {
                match publish_http_cross_sign(
                    &state.config.audit_cross_sign_url,
                    anchor_id,
                    anchor_ref,
                    root_hash,
                )
                .await
                {
                    Ok(receipt) => {
                        mark_confirmed(state, pub_id, &receipt, None).await?;
                        info!(anchor_id, "cross-sign receipt stored");
                    }
                    Err(e) => mark_failed(state, pub_id, &e.to_string()).await?,
                }
            }
            "bitcoin_op_return" => {
                // A-1: cannot broadcast without a funded wallet. Leave submitted-style note.
                sqlx::query(
                    r#"
                    UPDATE anchor_publish
                    SET status = 'pending',
                        external_ref = $2,
                        error_message = $3,
                        updated_at = NOW()
                    WHERE id = $1
                    "#,
                )
                .bind(pub_id)
                .bind(format!("op_return_payload:{anchor_ref}"))
                .bind("A-1 requires an external funded Bitcoin wallet worker to broadcast OP_RETURN")
                .execute(&state.db)
                .await?;
            }
            other => {
                warn!(channel = other, "unknown anchor publish channel");
            }
        }
    }
    Ok(())
}

async fn mark_confirmed(
    state: &AppState,
    pub_id: i64,
    external_ref: &str,
    tsr: Option<&str>,
) -> AppResult<()> {
    let now = Utc::now();
    sqlx::query(
        r#"
        UPDATE anchor_publish
        SET status = 'confirmed',
            external_ref = $2,
            tx_hash_or_tsr = $3,
            published_at = $4,
            confirmed_at = $4,
            error_message = NULL,
            updated_at = NOW()
        WHERE id = $1
        "#,
    )
    .bind(pub_id)
    .bind(external_ref)
    .bind(tsr)
    .bind(now)
    .execute(&state.db)
    .await?;
    Ok(())
}

async fn mark_failed(state: &AppState, pub_id: i64, err: &str) -> AppResult<()> {
    sqlx::query(
        r#"
        UPDATE anchor_publish
        SET status = 'failed', error_message = $2, updated_at = NOW()
        WHERE id = $1
        "#,
    )
    .bind(pub_id)
    .bind(err.chars().take(500).collect::<String>())
    .execute(&state.db)
    .await?;
    Ok(())
}

/// A-5: load publication status for one anchor.
pub async fn get_anchor_publish_status(
    pool: &PgPool,
    anchor_id: i64,
) -> AppResult<AnchorPublishStatus> {
    let anchor = sqlx::query(
        "SELECT id, root_hash, anchor_ref, start_seq, end_seq FROM merkle_anchors WHERE id = $1",
    )
    .bind(anchor_id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| ApiError::NotFound("anchor not found".into()))?;

    let pubs = sqlx::query(
        r#"
        SELECT id, anchor_id, channel, external_ref, tx_hash_or_tsr, status,
               error_message, published_at::text, confirmed_at::text, created_at::text
        FROM anchor_publish WHERE anchor_id = $1 ORDER BY id ASC
        "#,
    )
    .bind(anchor_id)
    .fetch_all(pool)
    .await?;

    let publications: Vec<AnchorPublishRecord> = pubs
        .into_iter()
        .map(|r| AnchorPublishRecord {
            id: r.get("id"),
            anchor_id: r.get("anchor_id"),
            channel: r.get("channel"),
            external_ref: r.try_get("external_ref").ok(),
            tx_hash_or_tsr: r.try_get("tx_hash_or_tsr").ok(),
            status: r.get("status"),
            error_message: r.try_get("error_message").ok(),
            published_at: r.try_get("published_at").ok(),
            confirmed_at: r.try_get("confirmed_at").ok(),
            created_at: r.try_get("created_at").ok(),
        })
        .collect();

    let externally_confirmed = publications.iter().any(|p| p.status == "confirmed");

    Ok(AnchorPublishStatus {
        anchor_id,
        root_hash: anchor.get("root_hash"),
        anchor_ref: anchor.try_get("anchor_ref").ok(),
        start_seq: anchor.get("start_seq"),
        end_seq: anchor.get("end_seq"),
        publications,
        externally_confirmed,
    })
}

/// Worker entry: retry failed/pending TSA and cross-sign rows.
pub async fn process_pending_publishes(state: &AppState) -> AppResult<usize> {
    let rows = sqlx::query(
        r#"
        SELECT p.id, p.anchor_id, p.channel, a.anchor_ref, a.root_hash
        FROM anchor_publish p
        JOIN merkle_anchors a ON a.id = p.anchor_id
        WHERE p.status IN ('pending', 'failed')
          AND p.channel IN ('tsa', 'http_cross_sign')
        ORDER BY p.id ASC
        LIMIT 32
        "#,
    )
    .fetch_all(&state.db)
    .await?;

    let mut done = 0usize;
    for row in rows {
        let pub_id: i64 = row.get("id");
        let anchor_id: i64 = row.get("anchor_id");
        let channel: String = row.get("channel");
        let anchor_ref: String = row
            .try_get::<String, _>("anchor_ref")
            .unwrap_or_default();
        let root_hash: String = row.get("root_hash");
        if anchor_ref.is_empty() {
            continue;
        }
        // Reset to pending then process single
        sqlx::query("UPDATE anchor_publish SET status = 'pending', updated_at = NOW() WHERE id = $1")
            .bind(pub_id)
            .execute(&state.db)
            .await?;
        process_pending_for_anchor(state, anchor_id, &anchor_ref, &root_hash).await?;
        done += 1;
    }
    Ok(done)
}

// --- A-2 RFC 3161 minimal TimeStampReq ---

async fn publish_rfc3161_tsa(tsa_url: &str, message: &str) -> AppResult<(String, String)> {
    let imprint = Sha256::digest(message.as_bytes());
    let req_der = build_timestamp_req(&imprint);
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|e| ApiError::Internal(format!("http client: {e}")))?;

    let resp = client
        .post(tsa_url)
        .header("Content-Type", "application/timestamp-query")
        .body(req_der)
        .send()
        .await
        .map_err(|e| ApiError::Internal(format!("TSA request failed: {e}")))?;

    if !resp.status().is_success() {
        return Err(ApiError::Internal(format!(
            "TSA HTTP {}",
            resp.status()
        )));
    }
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| ApiError::Internal(format!("TSA body: {e}")))?;
    if bytes.len() < 32 {
        return Err(ApiError::Internal("TSA response too short".into()));
    }
    let tsr_b64 = B64.encode(&bytes);
    let tsr_hash = hex::encode(Sha256::digest(&bytes));
    Ok((format!("tsa-sha256:{tsr_hash}"), tsr_b64))
}

/// Minimal DER-encoded TimeStampReq (RFC 3161) with SHA-256 messageImprint, certReq=true.
fn build_timestamp_req(message_imprint: &[u8]) -> Vec<u8> {
    // AlgorithmIdentifier for id-sha256: 2.16.840.1.101.3.4.2.1
    // SEQUENCE { OID, NULL }
    let alg_id = der_seq(&[
        &der_oid(&[0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x01]),
        &[0x05, 0x00], // NULL
    ]);
    let imprint = der_seq(&[&alg_id, &der_octet_string(message_imprint)]);
    // MessageImprint is already a SEQUENCE
    // TSA policy optional — omit
    // nonce optional — omit
    // certReq TRUE [0] IMPLICIT BOOLEAN — use explicit BOOLEAN TRUE in SEQUENCE for simplicity
    // TimeStampReq ::= SEQUENCE { version INTEGER, messageImprint MessageImprint, ... certReq BOOLEAN OPTIONAL }
    let version = der_integer(1);
    let cert_req = [0x01, 0x01, 0xFF]; // BOOLEAN TRUE
    der_seq(&[&version, &imprint, &cert_req])
}

fn der_len(len: usize) -> Vec<u8> {
    if len < 0x80 {
        vec![len as u8]
    } else if len <= 0xFF {
        vec![0x81, len as u8]
    } else {
        vec![0x82, (len >> 8) as u8, (len & 0xFF) as u8]
    }
}

fn der_octet_string(data: &[u8]) -> Vec<u8> {
    let mut out = vec![0x04];
    out.extend(der_len(data.len()));
    out.extend_from_slice(data);
    out
}

fn der_integer(v: u32) -> Vec<u8> {
    // minimal positive integer encoding
    let mut bytes = v.to_be_bytes().to_vec();
    while bytes.len() > 1 && bytes[0] == 0 {
        bytes.remove(0);
    }
    if bytes[0] & 0x80 != 0 {
        bytes.insert(0, 0);
    }
    let mut out = vec![0x02];
    out.extend(der_len(bytes.len()));
    out.extend(bytes);
    out
}

fn der_oid(body: &[u8]) -> Vec<u8> {
    let mut out = vec![0x06];
    out.extend(der_len(body.len()));
    out.extend_from_slice(body);
    out
}

fn der_seq(parts: &[&[u8]]) -> Vec<u8> {
    let mut body = Vec::new();
    for p in parts {
        body.extend_from_slice(p);
    }
    let mut out = vec![0x30];
    out.extend(der_len(body.len()));
    out.extend(body);
    out
}

async fn publish_http_cross_sign(
    url: &str,
    anchor_id: i64,
    anchor_ref: &str,
    root_hash: &str,
) -> AppResult<String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| ApiError::Internal(format!("http client: {e}")))?;
    let body = json!({
        "anchor_id": anchor_id,
        "anchor_ref": anchor_ref,
        "root_hash": root_hash,
        "published_at": Utc::now().to_rfc3339(),
    });
    let resp = client
        .post(url)
        .json(&body)
        .send()
        .await
        .map_err(|e| ApiError::Internal(format!("cross-sign request failed: {e}")))?;
    if !resp.status().is_success() {
        return Err(ApiError::Internal(format!(
            "cross-sign HTTP {}",
            resp.status()
        )));
    }
    let text = resp.text().await.unwrap_or_default();
    let receipt_hash = hex::encode(Sha256::digest(text.as_bytes()));
    Ok(format!("http-receipt-sha256:{receipt_hash}"))
}
