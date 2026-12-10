import { useState } from 'react';
import { PageHeader } from '@/components/layout/PageHeader';
import { authApi } from '@/services/authApi';
import { useToast } from '@/hooks/useToast';
import { clientAudit } from '@/lib/clientAudit';
import {
  exportOperatorKeyBackup,
  importOperatorKeyBackup,
  rotateOperatorKey,
} from '@/lib/operatorSeal';

export function Settings() {
  const { pushToast } = useToast();
  const [pw, setPw] = useState({ current: '', next: '' });
  const [op, setOp] = useState({ email: '', password: '', role: 'operator' });
  const [mfaSecret, setMfaSecret] = useState<string | null>(null);
  const [mfaUri, setMfaUri] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [backupPass, setBackupPass] = useState('');
  const [restorePass, setRestorePass] = useState('');
  const [restoreJson, setRestoreJson] = useState('');
  const [rotateText, setRotateText] = useState('');

  const changePassword = async () => {
    setBusy(true);
    try {
      await authApi.changePassword({
        current_password: pw.current,
        new_password: pw.next,
      });
      clientAudit('auth.password_change');
      pushToast('success', 'Password updated — sign in again if sessions were revoked');
      setPw({ current: '', next: '' });
    } catch {
      pushToast('error', 'Password change failed');
    } finally {
      setBusy(false);
    }
  };

  const confirmMfaCode = async () => {
    setBusy(true);
    try {
      await authApi.confirmMfa(mfaCode);
      setMfaSecret(null);
      setMfaUri(null);
      setMfaCode('');
      clientAudit('auth.mfa_enabled');
      pushToast('success', 'MFA is active. Sign out and sign in again with a code from your app');
    } catch {
      pushToast('error', 'Code rejected. Check the app and try the current code');
    } finally {
      setBusy(false);
    }
  };

  const regenMfa = async () => {
    setBusy(true);
    try {
      const res = await authApi.regenerateMfa();
      setMfaSecret(res.secret_base32 ?? null);
      setMfaUri(res.otpauth_uri ?? null);
      setMfaCode('');
      clientAudit('auth.mfa_regenerate');
      pushToast('success', 'Add the key to your app, then enter a code to activate it');
    } catch {
      pushToast('error', 'MFA regenerate failed (need MFA-verified session)');
    } finally {
      setBusy(false);
    }
  };

  const createOperator = async () => {
    setBusy(true);
    try {
      const res = await authApi.createOperator(op);
      clientAudit('auth.operator_create', op.email, { role: op.role });
      pushToast('success', `Operator created: ${res.email ?? op.email}`);
      setOp({ email: '', password: '', role: 'operator' });
    } catch {
      pushToast('error', 'Create operator failed (admin + MFA required)');
    } finally {
      setBusy(false);
    }
  };

  const downloadBackup = async () => {
    setBusy(true);
    try {
      const json = await exportOperatorKeyBackup(backupPass);
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'operator-key-backup.json';
      link.click();
      URL.revokeObjectURL(url);
      clientAudit('operator_key.export');
      setBackupPass('');
      pushToast('success', 'Backup downloaded. Store it offline with its passphrase.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Backup failed');
    } finally {
      setBusy(false);
    }
  };

  const restoreBackup = async () => {
    setBusy(true);
    try {
      await importOperatorKeyBackup(restoreJson, restorePass);
      clientAudit('operator_key.restore');
      setRestoreJson('');
      setRestorePass('');
      pushToast('success', 'Operator key restored');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Restore failed');
    } finally {
      setBusy(false);
    }
  };

  const rotateKey = async () => {
    setBusy(true);
    try {
      await rotateOperatorKey();
      clientAudit('operator_key.rotate');
      setRotateText('');
      pushToast('success', 'Operator key rotated. Re-enrol every device.');
    } catch {
      pushToast('error', 'Key rotation failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8 p-6 font-mono">
      <PageHeader
        title="SETTINGS"
        subtitle="Password, MFA, and operator provisioning"
      />

      <section className="space-y-3 max-w-lg rounded-lg border border-[#1E293B] bg-[#0F172A] p-4">
        <h2 className="text-sm text-[#38BDF8]">Change password</h2>
        <input
          type="password"
          placeholder="Current password"
          value={pw.current}
          onChange={(e) => setPw((s) => ({ ...s, current: e.target.value }))}
          className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-xs"
        />
        <input
          type="password"
          placeholder="New password"
          value={pw.next}
          onChange={(e) => setPw((s) => ({ ...s, next: e.target.value }))}
          className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-xs"
        />
        <button
          type="button"
          disabled={busy || !pw.current || !pw.next}
          onClick={() => void changePassword()}
          className="px-3 py-1.5 rounded bg-[#38BDF8] text-[#0B0F17] text-xs font-bold disabled:opacity-50"
        >
          Update password
        </button>
      </section>

      <section className="space-y-3 max-w-lg rounded-lg border border-[#1E293B] bg-[#0F172A] p-4">
        <h2 className="text-sm text-[#38BDF8]">MFA</h2>
        <button
          type="button"
          disabled={busy}
          onClick={() => void regenMfa()}
          className="px-3 py-1.5 rounded bg-[#F59E0B] text-[#0B0F17] text-xs font-bold disabled:opacity-50"
        >
          Regenerate MFA secret
        </button>
        {mfaSecret && (
          <div className="space-y-2">
            <p className="text-[11px] text-[#F59E0B] break-all">Key (enter in your app): {mfaSecret}</p>
            {mfaUri && (
              <a className="text-[11px] text-[#38BDF8] break-all" href={mfaUri}>Open in authenticator app</a>
            )}
            <div className="flex gap-2">
              <input
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric"
                placeholder="6-digit code"
                className="w-32 rounded bg-[#0B0F17] border border-[#1E293B] px-2 py-1 text-xs"
              />
              <button
                type="button"
                disabled={busy || mfaCode.length !== 6}
                onClick={() => void confirmMfaCode()}
                className="px-3 py-1.5 rounded bg-[#38BDF8] text-[#0B0F17] text-xs font-bold disabled:opacity-50"
              >
                Activate MFA
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="space-y-3 max-w-lg rounded-lg border border-[#1E293B] bg-[#0F172A] p-4">
        <h2 className="text-sm text-[#38BDF8]">Create operator (admin)</h2>
        <input
          type="email"
          placeholder="email"
          value={op.email}
          onChange={(e) => setOp((s) => ({ ...s, email: e.target.value }))}
          className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-xs"
        />
        <input
          type="password"
          placeholder="temporary password"
          value={op.password}
          onChange={(e) => setOp((s) => ({ ...s, password: e.target.value }))}
          className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-xs"
        />
        <select
          value={op.role}
          onChange={(e) => setOp((s) => ({ ...s, role: e.target.value }))}
          className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-xs"
        >
          <option value="operator">operator</option>
          <option value="auditor">auditor</option>
          <option value="admin">admin</option>
          <option value="break_glass">break_glass</option>
        </select>
        <button
          type="button"
          disabled={busy || !op.email || !op.password}
          onClick={() => void createOperator()}
          className="px-3 py-1.5 rounded bg-[#22C55E] text-[#0B0F17] text-xs font-bold disabled:opacity-50"
        >
          Create operator
        </button>
      </section>

      <section className="space-y-3 max-w-lg rounded-lg border border-[#1E293B] bg-[#0F172A] p-4">
        <h2 className="text-sm text-[#38BDF8]">Operator key backup</h2>
        <p className="text-xs text-[#94A3B8]">
          Keys created before this feature cannot be exported. Rotate the key first if you need a backup.
        </p>
        <input
          type="password"
          placeholder="Backup passphrase (min 12 characters)"
          value={backupPass}
          onChange={(e) => setBackupPass(e.target.value)}
          className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-xs"
        />
        <button
          type="button"
          disabled={busy || backupPass.length < 12}
          onClick={() => void downloadBackup()}
          className="px-3 py-1.5 rounded bg-[#38BDF8] text-[#0B0F17] text-xs font-bold disabled:opacity-50"
        >
          Download encrypted backup
        </button>
      </section>

      <section className="space-y-3 max-w-lg rounded-lg border border-[#1E293B] bg-[#0F172A] p-4">
        <h2 className="text-sm text-[#38BDF8]">Restore operator key</h2>
        <p className="text-xs text-[#94A3B8]">
          Replaces the operator key stored in this browser.
        </p>
        <input
          type="file"
          accept="application/json,.json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void file.text().then(setRestoreJson);
          }}
          className="w-full text-xs"
        />
        <input
          type="password"
          placeholder="Backup passphrase"
          value={restorePass}
          onChange={(e) => setRestorePass(e.target.value)}
          className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-xs"
        />
        <button
          type="button"
          disabled={busy || !restoreJson || !restorePass}
          onClick={() => void restoreBackup()}
          className="px-3 py-1.5 rounded bg-[#38BDF8] text-[#0B0F17] text-xs font-bold disabled:opacity-50"
        >
          Restore key
        </button>
      </section>

      <section className="space-y-3 max-w-lg rounded-lg border border-[#1E293B] bg-[#0F172A] p-4">
        <h2 className="text-sm text-[#F87171]">Rotate operator key</h2>
        <p className="text-xs text-[#94A3B8]">
          Creates a new key. Devices enrolled under the old key become unreadable and must be re-enrolled.
          Type ROTATE to confirm.
        </p>
        <input
          type="text"
          placeholder="Type ROTATE"
          value={rotateText}
          onChange={(e) => setRotateText(e.target.value)}
          className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-xs"
        />
        <button
          type="button"
          disabled={busy || rotateText !== 'ROTATE'}
          onClick={() => void rotateKey()}
          className="px-3 py-1.5 rounded bg-[#F87171] text-[#0B0F17] text-xs font-bold disabled:opacity-50"
        >
          Rotate key
        </button>
      </section>
    </div>
  );
}
