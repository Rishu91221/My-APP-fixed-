import { useState } from 'react';
import { enrollBiometricUnlock, unlockWithBiometric } from '@/lib/operatorUnlock';

interface BiometricUnlockProps {
  mode: 'unlock' | 'enroll';
  onDone: () => void;
}

export function BiometricUnlock({ mode, onDone }: BiometricUnlockProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'enroll') await enrollBiometricUnlock();
      else await unlockWithBiometric();
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Biometric step failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="bio-unlock-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
      <div className="w-full max-w-sm space-y-4 rounded-lg bg-[#0F172A] p-6 font-mono text-[#F1F5F9]">
        <h2 id="bio-unlock-title" className="text-lg">
          {mode === 'enroll' ? 'Enable biometric unlock' : 'Unlock operator key'}
        </h2>
        <p className="text-sm text-[#94A3B8]">
          {mode === 'enroll'
            ? 'Confirm with your fingerprint or face to protect your operator key.'
            : 'Confirm with your fingerprint or face to read device output.'}
        </p>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <button
          type="button"
          onClick={run}
          disabled={busy}
          className="w-full rounded bg-[#22D3EE] px-4 py-2 text-[#0F172A] disabled:opacity-50"
        >
          {busy ? 'Waiting...' : 'Continue with biometrics'}
        </button>
      </div>
    </div>
  );
}
