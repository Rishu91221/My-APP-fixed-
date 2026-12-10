import { isX25519Supported, markOperatorUnlocked } from '@/lib/operatorSeal';

const RP_NAME = 'Platform Operator Console';
const CRED_KEY = 'operator_unlock_credential_id';
const PRF_SALT = new TextEncoder().encode('platform-operator-unlock-v1');

function toB64(bytes: Uint8Array): string {
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}

function fromB64(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

export function hasEnrolledBiometric(): boolean {
  return !!localStorage.getItem(CRED_KEY);
}

async function platformAuthenticatorAvailable(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential) return false;
  const check = PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable;
  return typeof check === 'function' ? check.call(PublicKeyCredential) : false;
}

/** Enrolls a platform passkey with the PRF extension. Refuses on unsupported browsers. */
export async function enrollBiometricUnlock(): Promise<void> {
  if (!(await isX25519Supported())) {
    throw new Error('This browser cannot create operator keys (X25519 unsupported). Use a current Chrome, Edge, Safari or Firefox.');
  }
  if (!(await platformAuthenticatorAvailable())) {
    throw new Error('No fingerprint or face unlock is available on this device.');
  }
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: RP_NAME },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'operator', displayName: 'Operator' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      authenticatorSelection: { userVerification: 'required', residentKey: 'preferred' },
      extensions: { prf: { eval: { first: PRF_SALT } } } as unknown as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error('Biometric enrollment was cancelled.');
  const ext = cred.getClientExtensionResults() as { prf?: { enabled?: boolean } };
  if (!ext.prf?.enabled) {
    throw new Error('This authenticator does not support the PRF extension required for operator keys.');
  }
  localStorage.setItem(CRED_KEY, toB64(new Uint8Array(cred.rawId)));
  markOperatorUnlocked();
}

/** Requires a user-verified platform assertion (fingerprint or face). A script cannot produce one without the authenticator. */
export async function unlockWithBiometric(): Promise<void> {
  const stored = localStorage.getItem(CRED_KEY);
  if (!stored) throw new Error('No biometric unlock is enrolled on this browser.');
  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{ type: 'public-key', id: fromB64(stored) as BufferSource }],
      userVerification: 'required',
      extensions: { prf: { eval: { first: PRF_SALT } } } as unknown as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;
  if (!assertion) throw new Error('Biometric unlock was cancelled.');
  markOperatorUnlocked();
}
