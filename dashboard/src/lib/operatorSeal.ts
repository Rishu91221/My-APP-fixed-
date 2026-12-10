// Operator end-to-end key for device events.
// Private key: WebCrypto X25519, non-extractable, stored in IndexedDB.
// Sealed event layout (matches the Android EventSeal): ephemeral_pub(32) || nonce(12) || ciphertext+tag.
// Key = HKDF-SHA256(ikm = X25519 shared secret, salt = ephemeral_pub || operator_pub, info = "c2-event-v1").
// AES-256-GCM with the event channel name as additional data.

const DB_NAME = 'c2-operator-keys';
const STORE_NAME = 'keys';
const KEY_ID = 'operator-x25519';
const INFO = new TextEncoder().encode('c2-event-v1');
const X25519 = { name: 'X25519' } as unknown as AlgorithmIdentifier;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE_NAME);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readStoredPair(): Promise<CryptoKeyPair | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(KEY_ID);
    req.onsuccess = () => resolve(req.result as CryptoKeyPair | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function writeStoredPair(pair: CryptoKeyPair): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(pair, KEY_ID);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// Used when opening events: never creates a key. A missing key must fail loudly,
// because a new key would silently make every enrolled device unreadable.
async function existingKeyPair(): Promise<CryptoKeyPair> {
  const pair = await readStoredPair();
  if (!pair) throw new Error('operator key missing: events cannot be opened');
  return pair;
}

async function operatorKeyPair(): Promise<CryptoKeyPair> {
  const existing = await readStoredPair();
  if (existing) return existing;
  // Extractable so that an encrypted backup can be made. Keys created before this change stay non-extractable.
  const pair = (await crypto.subtle.generateKey(X25519, true, ['deriveBits'])) as CryptoKeyPair;
  await writeStoredPair(pair);
  return pair;
}

// Backup format: the private key (PKCS#8) is sealed under a passphrase with PBKDF2-SHA256 -> AES-256-GCM.
// The public key is stored in clear; it is not secret.
const BACKUP_VERSION = 1;
const PBKDF2_ITERATIONS = 600_000;

function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text);
}

function fromBase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

async function deriveBackupKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** Seals the current operator key under a passphrase. Fails for keys created before extractable keys existed. */
export async function exportOperatorKeyBackup(passphrase: string): Promise<string> {
  if (passphrase.length < 12) throw new Error('passphrase must be at least 12 characters');
  const pair = await existingKeyPair();
  let pkcs8: ArrayBuffer;
  try {
    pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
  } catch {
    throw new Error('operator key is not extractable; rotate the operator key first');
  }
  const publicRaw = await rawPublicKey(pair);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aesKey = await deriveBackupKey(passphrase, salt);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, aesKey, pkcs8));
  return JSON.stringify({
    v: BACKUP_VERSION,
    public: toBase64(publicRaw),
    salt: toBase64(salt),
    iv: toBase64(iv),
    ct: toBase64(ct),
  });
}

/** Restores a backup as the stored operator key. This replaces any current key. */
export async function importOperatorKeyBackup(backupJson: string, passphrase: string): Promise<void> {
  const backup = JSON.parse(backupJson) as { v: number; public: string; salt: string; iv: string; ct: string };
  if (backup.v !== BACKUP_VERSION) throw new Error('unsupported operator key backup version');
  const aesKey = await deriveBackupKey(passphrase, fromBase64(backup.salt));
  const pkcs8 = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(backup.iv) as BufferSource },
    aesKey,
    fromBase64(backup.ct) as BufferSource,
  );
  const privateKey = await crypto.subtle.importKey('pkcs8', pkcs8, X25519, true, ['deriveBits']);
  const publicKey = await crypto.subtle.importKey('raw', fromBase64(backup.public) as BufferSource, X25519, true, []);
  await writeStoredPair({ privateKey, publicKey } as CryptoKeyPair);
}

/**
 * Replaces the operator key with a new extractable one. Devices enrolled under the old key
 * cannot be read afterwards and must be re-enrolled.
 */
export async function rotateOperatorKey(): Promise<void> {
  const pair = (await crypto.subtle.generateKey(X25519, true, ['deriveBits'])) as CryptoKeyPair;
  await writeStoredPair(pair);
}

async function rawPublicKey(pair: CryptoKeyPair): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

// Hex public key that goes into the enrollment QR code so devices can pin it.
export async function operatorPublicKeyHex(): Promise<string> {
  return toHex(await rawPublicKey(await operatorKeyPair()));
}

// Opens one sealed device event. Returns the plaintext as base64.
async function openOne(channel: string, sealedB64: string): Promise<string> {
  const sealed = fromBase64(sealedB64);
  if (sealed.length < 32 + 12 + 16) throw new Error('sealed event too short');
  const ephPub = sealed.slice(0, 32);
  const nonce = sealed.slice(32, 44);
  const ciphertext = sealed.slice(44);

  const pair = await existingKeyPair();
  const operatorPub = await rawPublicKey(pair);
  const ephKey = await crypto.subtle.importKey('raw', ephPub, X25519, false, []);
  const shared = await crypto.subtle.deriveBits(
    { name: 'X25519', public: ephKey } as unknown as AlgorithmIdentifier,
    pair.privateKey,
    256
  );
  const hkdfKey = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveBits']);
  const keyBits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: concat(ephPub, operatorPub) as BufferSource, info: INFO },
    hkdfKey,
    256
  );
  const aesKey = await crypto.subtle.importKey('raw', keyBits, { name: 'AES-GCM' }, false, ['decrypt']);
  const plain = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: nonce,
      additionalData: new TextEncoder().encode(channel),
      tagLength: 128,
    },
    aesKey,
    ciphertext
  );
  return toBase64(new Uint8Array(plain));
}

// Frames are opened one at a time, in arrival order. A failed frame does not block the queue.
let openChain: Promise<unknown> = Promise.resolve();

// Phase 11: an in-memory session gate. Opening frames requires a recent biometric unlock.
const UNLOCK_WINDOW_MS = 15 * 60 * 1000;
let unlockedUntil = 0;

export function markOperatorUnlocked(): void {
  unlockedUntil = Date.now() + UNLOCK_WINDOW_MS;
}

export function lockOperatorKey(): void {
  unlockedUntil = 0;
}

export function isOperatorUnlocked(): boolean {
  return Date.now() < unlockedUntil;
}

// 11.2: feature-detect X25519 before enrolling; old browsers must refuse enrollment, not fail silently.
export async function isX25519Supported(): Promise<boolean> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return false;
  try {
    await crypto.subtle.generateKey(X25519, false, ['deriveBits']);
    return true;
  } catch {
    return false;
  }
}

export function openOperatorFrame(channel: string, sealedB64: string): Promise<string> {
  if (!isOperatorUnlocked()) {
    // 11.5: refuse before any decryption happens while the key is locked.
    return Promise.reject(new Error('operator key locked: biometric unlock required'));
  }
  const run = openChain.then(() => openOne(channel, sealedB64));
  openChain = run.catch(() => undefined);
  return run;
}
