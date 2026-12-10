use aws_sdk_s3::primitives::ByteStream;
use aws_sdk_s3::Client as S3Client;
use rand::{rngs::OsRng, RngCore};
use sha2::{Digest, Sha256};

use crate::crypto::dek;
use crate::error::{ApiError, AppResult};

/// Object layout: MAGIC | u32 BE length of wrapped DEK | wrapped DEK | ciphertext.
/// The DEK is wrapped under the master key and the body under the DEK, so compromising one object's DEK
/// exposes only that object.
const OBJECT_MAGIC: &[u8; 4] = b"DEK1";

/// Encrypts `plaintext` under a fresh per-object DEK and stores it. Returns (sha256 of plaintext, wrapped DEK).
pub async fn put_encrypted_artifact(
    s3: &S3Client,
    bucket: &str,
    key: &str,
    master_key: &[u8; 32],
    plaintext: &[u8],
) -> AppResult<(String, Vec<u8>)> {
    let sha_hex = hex::encode(Sha256::digest(plaintext));

    let mut dek_bytes = [0_u8; 32];
    OsRng.fill_bytes(&mut dek_bytes);
    let wrapped_dek = dek::wrap_key(master_key, &dek_bytes)?;
    let body = dek::wrap_key(&dek_bytes, plaintext)?;

    let mut object = Vec::with_capacity(OBJECT_MAGIC.len() + 4 + wrapped_dek.len() + body.len());
    object.extend_from_slice(OBJECT_MAGIC);
    object.extend_from_slice(&(wrapped_dek.len() as u32).to_be_bytes());
    object.extend_from_slice(&wrapped_dek);
    object.extend_from_slice(&body);

    s3.put_object()
        .bucket(bucket)
        .key(key)
        .body(ByteStream::from(object))
        .send()
        .await
        .map_err(|e| ApiError::ServiceUnavailable(format!("s3 put_object error: {e}")))?;

    Ok((sha_hex, wrapped_dek))
}

pub async fn get_decrypted_artifact(
    s3: &S3Client,
    bucket: &str,
    key: &str,
    master_key: &[u8; 32],
) -> AppResult<Vec<u8>> {
    let resp = s3
        .get_object()
        .bucket(bucket)
        .key(key)
        .send()
        .await
        .map_err(|e| ApiError::ServiceUnavailable(format!("s3 get_object error: {e}")))?;

    let data = resp
        .body
        .collect()
        .await
        .map_err(|e| ApiError::Internal(format!("s3 body read error: {e}")))?
        .into_bytes();

    if data.len() < OBJECT_MAGIC.len() + 4 || &data[..OBJECT_MAGIC.len()] != OBJECT_MAGIC {
        // Legacy objects were encrypted directly under the master key (no per-object DEK). Read them for compatibility.
        return dek::unwrap_key(master_key, &data);
    }

    let header_end = OBJECT_MAGIC.len() + 4;
    let mut len_bytes = [0_u8; 4];
    len_bytes.copy_from_slice(&data[OBJECT_MAGIC.len()..header_end]);
    let wrapped_len = u32::from_be_bytes(len_bytes) as usize;
    if data.len() < header_end + wrapped_len {
        return Err(ApiError::BadRequest("artifact header truncated".into()));
    }
    let wrapped_dek = &data[header_end..header_end + wrapped_len];
    let body = &data[header_end + wrapped_len..];

    let dek_vec = dek::unwrap_key(master_key, wrapped_dek)?;
    let dek_bytes: [u8; 32] = dek_vec
        .try_into()
        .map_err(|_| ApiError::Internal("unwrapped DEK has wrong length".into()))?;
    dek::unwrap_key(&dek_bytes, body)
}

/// Deletes one object. S3 treats deleting an absent key as success, so repeating a destruct is safe.
pub async fn delete_object(s3: &S3Client, bucket: &str, key: &str) -> AppResult<()> {
    s3.delete_object()
        .bucket(bucket)
        .key(key)
        .send()
        .await
        .map_err(|e| ApiError::ServiceUnavailable(format!("s3 delete_object error: {e}")))?;
    Ok(())
}

pub async fn object_exists(s3: &S3Client, bucket: &str, key: &str) -> AppResult<bool> {
    match s3.head_object().bucket(bucket).key(key).send().await {
        Ok(_) => Ok(true),
        Err(e) => {
            if e.as_service_error().map(|se| se.is_not_found()).unwrap_or(false) {
                Ok(false)
            } else {
                Err(ApiError::ServiceUnavailable(format!("s3 head_object error: {e}")))
            }
        }
    }
}
