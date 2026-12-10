import React, { useState } from 'react';
import { KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react';
import { authApi } from '@/services/authApi';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/hooks/useToast';
import { parseApiError } from '@/lib/errors';
import { MfaInput } from './MfaInput';
import type { OperatorUser } from '@/types/auth';

export interface LoginFormProps {
  onSuccess?: (user: OperatorUser) => void;
}

export function LoginForm({ onSuccess }: LoginFormProps) {
  const setSession = useAuthStore((s) => s.setSession);
  const { pushToast } = useToast();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password) return;

    setSubmitting(true);
    try {
      const trimmed = identifier.trim();
      const res = await authApi.login({
        email: trimmed,
        operator_id: trimmed,
        password,
        passphrase: password,
      });

      if (res.mfaRequired && res.challengeToken) {
        setChallengeToken(res.challengeToken);
        pushToast('info', 'Multi-factor authentication code required');
        return;
      }

      if (!res.token) {
        throw new Error('Authentication succeeded without a session token');
      }

      setSession(res.token, res.operator);
      pushToast('success', 'Operator session established');
      onSuccess?.(res.operator);
    } catch (err) {
      pushToast('error', parseApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challengeToken || mfaCode.length !== 6) return;

    setSubmitting(true);
    try {
      const res = await authApi.verifyMfa({
        challenge_token: challengeToken,
        code: mfaCode,
      });

      if (!res.token) {
        throw new Error('MFA verification did not return a session token');
      }

      setSession(res.token, res.operator);
      pushToast('success', 'MFA verified — session active');
      onSuccess?.(res.operator);
    } catch (err) {
      pushToast('error', parseApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (challengeToken) {
    return (
      <form onSubmit={handleMfaSubmit} className="space-y-5 font-mono">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-[#22C55E]/15 border border-[#22C55E]/35 text-[#22C55E]">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#F1F5F9]">MFA Verification</h2>
            <p className="text-[11px] text-[#94A3B8]">Enter the 6-digit authenticator token</p>
          </div>
        </div>

        <MfaInput value={mfaCode} onChange={setMfaCode} disabled={submitting} />

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setChallengeToken(null);
              setMfaCode('');
            }}
            className="px-3 py-2.5 rounded bg-[#0B0F17] border border-[#1E293B] text-xs text-[#94A3B8] hover:text-[#F1F5F9]"
          >
            Back
          </button>
          <button
            type="submit"
            disabled={submitting || mfaCode.length !== 6}
            className="flex-1 py-2.5 rounded bg-[#38BDF8] hover:bg-[#38BDF8]/90 disabled:opacity-50 text-[#0B0F17] font-bold text-xs uppercase tracking-wider"
          >
            {submitting ? 'Verifying...' : 'Verify Code'}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={handleCredentialsSubmit} className="space-y-5 font-mono">
      <div className="flex items-center gap-3">
        <div className="p-2.5 rounded-lg bg-[#38BDF8]/15 border border-[#38BDF8]/35 text-[#38BDF8]">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-base font-bold tracking-wide text-[#F1F5F9]">OPERATOR CONSOLE</h1>
          <p className="text-[11px] text-[#94A3B8]">Authenticate to access command telemetry</p>
        </div>
      </div>

      <div className="space-y-3.5 text-xs">
        <div>
          <label className="block text-[11px] text-[#94A3B8] mb-1">EMAIL OR OPERATOR ID</label>
          <div className="relative">
            <Mail className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              required
              autoFocus
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="operator@command.local"
              className="w-full pl-9 pr-3 py-2.5 rounded bg-[#0B0F17] border border-[#1E293B] focus:border-[#38BDF8] focus:outline-none text-[#F1F5F9]"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] text-[#94A3B8] mb-1">PASSWORD / PASSPHRASE</label>
          <div className="relative">
            <Lock className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full pl-9 pr-3 py-2.5 rounded bg-[#0B0F17] border border-[#1E293B] focus:border-[#38BDF8] focus:outline-none text-[#F1F5F9]"
            />
          </div>
        </div>
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="w-full py-2.5 rounded bg-[#38BDF8] hover:bg-[#38BDF8]/90 disabled:opacity-50 text-[#0B0F17] font-bold text-xs uppercase tracking-wider transition-colors"
      >
        {submitting ? 'Authenticating...' : 'Sign In'}
      </button>
    </form>
  );
}
