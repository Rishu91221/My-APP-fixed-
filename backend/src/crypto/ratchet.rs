use hmac::{Hmac, Mac};
use rand::{rngs::OsRng, RngCore};
use ring::aead::{Aad, LessSafeKey, Nonce, UnboundKey, AES_256_GCM};
use serde::{Deserialize, Serialize};
use sha2::Sha256;

use crate::error::{ApiError, AppResult};

type HmacSha256 = Hmac<Sha256>;

/// Bump when the persisted ratchet layout or chain semantics change. Older state is rejected on load.
pub const RATCHET_SCHEMA: u32 = 2;
/// Maximum number of messages that can arrive ahead of, or be skipped before, the next expected one.
pub const MAX_RATCHET_SKIP: u64 = 256;

/// Chain convention, shared with the device: "send-init" is the device-to-server chain and
/// "recv-init" is the server-to-device chain. The server end is built with `init`, the device end with `init_device`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DoubleRatchet {
    #[serde(default)]
    pub schema: u32,
    pub root_key: [u8; 32],
    pub send_chain_key: [u8; 32],
    pub recv_chain_key: [u8; 32],
    pub send_counter: u64,
    pub recv_counter: u64,
    #[serde(default)]
    pub skipped_message_keys: Vec<SkippedKey>,
}

/// A message key kept for a message that arrived out of order, indexed by its counter.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SkippedKey {
    pub counter: u64,
    pub key: [u8; 32],
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RatchetMessage {
    pub counter: u64,
    pub nonce_b64: String,
    pub ciphertext_b64: String,
}

impl DoubleRatchet {
    /// Server end of the session.
    pub fn init(shared_secret: [u8; 32]) -> Self {
        Self::from_root(shared_secret, "recv-init", "send-init")
    }

    /// Device end of the session, mirroring the Android client.
    pub fn init_device(shared_secret: [u8; 32]) -> Self {
        Self::from_root(shared_secret, "send-init", "recv-init")
    }

    fn from_root(shared_secret: [u8; 32], send_label: &str, recv_label: &str) -> Self {
        Self {
            schema: RATCHET_SCHEMA,
            send_chain_key: kdf_chain(&shared_secret, send_label.as_bytes()),
            recv_chain_key: kdf_chain(&shared_secret, recv_label.as_bytes()),
            root_key: shared_secret,
            send_counter: 0,
            recv_counter: 0,
            skipped_message_keys: Vec::new(),
        }
    }

    /// Rejects state written under a different schema generation.
    pub fn ensure_schema(&self) -> AppResult<()> {
        if self.schema != RATCHET_SCHEMA {
            return Err(ApiError::Unauthorized(
                "ratchet state schema mismatch; perform /handshake again".into(),
            ));
        }
        Ok(())
    }

    pub fn encrypt(&mut self, plaintext: &[u8], aad: &[u8]) -> AppResult<RatchetMessage> {
        let msg_key = kdf_chain(&self.send_chain_key, b"msg-key");
        self.send_chain_key = kdf_chain(&self.send_chain_key, b"next-chain");

        let mut nonce_bytes = [0u8; 12];
        OsRng.fill_bytes(&mut nonce_bytes);
        let nonce = Nonce::assume_unique_for_key(nonce_bytes);

        let unbound = UnboundKey::new(&AES_256_GCM, &msg_key)
            .map_err(|_| ApiError::Internal("ratchet key error".into()))?;
        let key = LessSafeKey::new(unbound);

        let mut buf = plaintext.to_vec();
        key.seal_in_place_append_tag(nonce, Aad::from(aad), &mut buf)
            .map_err(|_| ApiError::Internal("ratchet encrypt failed".into()))?;

        let counter = self.send_counter;
        self.send_counter += 1;

        use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
        Ok(RatchetMessage {
            counter,
            nonce_b64: B64.encode(nonce_bytes),
            ciphertext_b64: B64.encode(buf),
        })
    }

    /// Decrypts a message. State changes are committed only after authentication succeeds,
    /// so a forged or corrupt message cannot move the session.
    pub fn decrypt(&mut self, msg: &RatchetMessage, aad: &[u8]) -> AppResult<Vec<u8>> {
        use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
        let nonce_raw = B64
            .decode(&msg.nonce_b64)
            .map_err(|_| ApiError::BadRequest("invalid nonce base64".into()))?;
        if nonce_raw.len() != 12 {
            return Err(ApiError::BadRequest("nonce must be 12 bytes".into()));
        }
        let mut nonce_bytes = [0u8; 12];
        nonce_bytes.copy_from_slice(&nonce_raw);
        let nonce = Nonce::assume_unique_for_key(nonce_bytes);

        let ct = B64
            .decode(&msg.ciphertext_b64)
            .map_err(|_| ApiError::BadRequest("invalid ciphertext base64".into()))?;

        let mut next = self.clone();
        let msg_key = next.take_message_key(msg.counter)?;

        let unbound = UnboundKey::new(&AES_256_GCM, &msg_key)
            .map_err(|_| ApiError::Internal("ratchet key error".into()))?;
        let key = LessSafeKey::new(unbound);
        let mut buf = ct;
        let pt = key
            .open_in_place(nonce, Aad::from(aad), &mut buf)
            .map_err(|_| ApiError::Unauthorized("ratchet decrypt failed".into()))?
            .to_vec();

        *self = next;
        Ok(pt)
    }

    /// Returns the message key for `counter`, advancing the receive chain and storing keys for
    /// any skipped counters. Consumed or stale counters are rejected as replays.
    fn take_message_key(&mut self, counter: u64) -> AppResult<[u8; 32]> {
        if let Some(pos) = self.skipped_message_keys.iter().position(|s| s.counter == counter) {
            return Ok(self.skipped_message_keys.remove(pos).key);
        }
        if counter < self.recv_counter {
            return Err(ApiError::Unauthorized("replayed or stale ratchet message".into()));
        }
        if counter - self.recv_counter > MAX_RATCHET_SKIP {
            return Err(ApiError::BadRequest("ratchet message counter too far ahead".into()));
        }
        while self.recv_counter < counter {
            let key = kdf_chain(&self.recv_chain_key, b"msg-key");
            self.recv_chain_key = kdf_chain(&self.recv_chain_key, b"next-chain");
            self.skipped_message_keys.push(SkippedKey { counter: self.recv_counter, key });
            self.recv_counter += 1;
        }
        let key = kdf_chain(&self.recv_chain_key, b"msg-key");
        self.recv_chain_key = kdf_chain(&self.recv_chain_key, b"next-chain");
        self.recv_counter += 1;
        while self.skipped_message_keys.len() > MAX_RATCHET_SKIP as usize {
            self.skipped_message_keys.remove(0);
        }
        Ok(key)
    }
}

fn kdf_chain(chain_key: &[u8; 32], label: &[u8]) -> [u8; 32] {
    let mut mac = HmacSha256::new_from_slice(chain_key).expect("HMAC key valid");
    mac.update(label);
    let out = mac.finalize().into_bytes();
    let mut next = [0u8; 32];
    next.copy_from_slice(&out);
    next
}
