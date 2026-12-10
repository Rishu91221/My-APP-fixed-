use rand::{rngs::OsRng, RngCore};
use ring::aead::{Aad, LessSafeKey, Nonce, UnboundKey, AES_256_GCM};

use crate::error::{ApiError, AppResult};

pub fn wrap_key(master_key: &[u8; 32], plaintext_key: &[u8]) -> AppResult<Vec<u8>> {
    let unbound = UnboundKey::new(&AES_256_GCM, master_key)
        .map_err(|_| ApiError::Internal("invalid master key".into()))?;
    let key = LessSafeKey::new(unbound);

    let mut nonce_bytes = [0u8; 12];
    OsRng.fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::assume_unique_for_key(nonce_bytes);

    let mut buffer = plaintext_key.to_vec();
    key.seal_in_place_append_tag(nonce, Aad::empty(), &mut buffer)
        .map_err(|_| ApiError::Internal("aes-gcm seal failed".into()))?;

    let mut out = Vec::with_capacity(12 + buffer.len());
    out.extend_from_slice(&nonce_bytes);
    out.extend_from_slice(&buffer);
    Ok(out)
}

pub fn unwrap_key(master_key: &[u8; 32], wrapped: &[u8]) -> AppResult<Vec<u8>> {
    if wrapped.len() < 12 + 16 {
        return Err(ApiError::BadRequest("wrapped key payload too short".into()));
    }
    let (nonce_slice, ct_and_tag) = wrapped.split_at(12);
    let mut nonce_bytes = [0u8; 12];
    nonce_bytes.copy_from_slice(nonce_slice);
    let nonce = Nonce::assume_unique_for_key(nonce_bytes);

    let unbound = UnboundKey::new(&AES_256_GCM, master_key)
        .map_err(|_| ApiError::Internal("invalid master key".into()))?;
    let key = LessSafeKey::new(unbound);

    let mut buffer = ct_and_tag.to_vec();
    let plaintext = key
        .open_in_place(nonce, Aad::empty(), &mut buffer)
        .map_err(|_| ApiError::Unauthorized("aes-gcm open failed".into()))?;
    Ok(plaintext.to_vec())
}
