use uuid::Uuid;
use x25519_dalek::{PublicKey, StaticSecret};
use rand::rngs::OsRng;
use sha2::Sha256;

use crate::error::{ApiError, AppResult};


pub fn generate_x25519_keypair() -> ([u8; 32], [u8; 32]) {
    let secret = StaticSecret::random_from_rng(OsRng);
    let public = PublicKey::from(&secret);
    (secret.to_bytes(), public.to_bytes())
}

pub fn compute_dh_shared(our_priv: &[u8; 32], peer_pub: &[u8; 32]) -> [u8; 32] {
    let secret = StaticSecret::from(*our_priv);
    let peer = PublicKey::from(*peer_pub);
    secret.diffie_hellman(&peer).to_bytes()
}

/// HKDF-SHA256 root derivation, matching the device's KeyDerivation.deriveKey.
/// IKM is psk || dh_secret, salt is the handshake salt, info is the device info string.
pub fn derive_x3dh_root_key(
    dh_secret: &[u8; 32],
    psk: &[u8; 32],
    salt: &[u8],
    info: &[u8],
) -> AppResult<[u8; 32]> {
    let mut ikm = [0u8; 64];
    ikm[..32].copy_from_slice(psk);
    ikm[32..].copy_from_slice(dh_secret);
    let hk = hkdf::Hkdf::<Sha256>::new(Some(salt), &ikm);
    ikm.fill(0);
    let mut out = [0u8; 32];
    hk.expand(info, &mut out)
        .map_err(|e| ApiError::Internal(format!("hkdf expand error: {e:?}")))?;
    Ok(out)
}

/// Device-specific HKDF info string shared with the Android client.
pub fn x3dh_info_for_device(device_id: Uuid) -> Vec<u8> {
    format!("platform-x3dh-lite-v1:{device_id}").into_bytes()
}
