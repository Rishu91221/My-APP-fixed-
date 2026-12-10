import React, { useState } from 'react';
import { HeartPulse, KeyRound, Lock, ShieldAlert, Unlock } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import {
  useArmDeadman,
  useDeadmanStatus,
  useDisarmDeadman,
  useExportDeadmanShares,
  useRecoverDeadman,
  useSendDeadmanHeartbeat,
} from '@/hooks/useDeadmanSwitch';
import { formatRelativeTime } from '@/lib/formatters';

export function DeadmanPage() {
  const { data: status, isLoading } = useDeadmanStatus();
  const armMutation = useArmDeadman();
  const disarmMutation = useDisarmDeadman();
  const exportMutation = useExportDeadmanShares();
  const [disarmShares, setDisarmShares] = useState('');
  const heartbeatMutation = useSendDeadmanHeartbeat();
  const recoverMutation = useRecoverDeadman();

  const [threshold, setThreshold] = useState(3);
  const [totalShares, setTotalShares] = useState(5);
  const [sharesText, setSharesText] = useState('');
  const [recoveredSecret, setRecoveredSecret] = useState<string | null>(null);

  const isArmed = Boolean(status?.armed);

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    const shares = sharesText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (shares.length === 0) return;
    const res = await recoverMutation.mutateAsync({ shares });
    // The secret is never returned or shown. Report only whether the quorum was accepted.
    const accepted = (res as { ok?: boolean }).ok === true;
    setRecoveredSecret(
      accepted
        ? 'Quorum accepted. Deadman state cleared. The secret is not returned.'
        : 'Shares did not reconstruct the armed secret.'
    );
  };

  return (
    <div className="space-y-6 font-mono">
      <PageHeader
        title="DEADMAN SHAMIR SWITCH"
        subtitle="Threshold GF(256) secret guard, operator heartbeat timer, and quorum recovery"
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 p-5 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-5 text-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <ShieldAlert
                className={`w-5 h-5 ${isArmed ? 'text-[#22C55E]' : 'text-[#F59E0B]'}`}
              />
              <div>
                <h2 className="text-sm font-bold text-[#F1F5F9]">Switch Guard Status</h2>
                <p className="text-[11px] text-[#94A3B8]">
                  {isLoading
                    ? 'Checking switch state...'
                    : isArmed
                      ? 'ARMED — Heartbeat required before expiry'
                      : 'DISARMED — Standby mode'}
                </p>
              </div>
            </div>

            <span
              className={`px-2.5 py-1 rounded text-[10px] font-bold uppercase border ${
                isArmed
                  ? 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/40'
                  : 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/40'
              }`}
            >
              {isArmed ? 'ARMED' : 'DISARMED'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 p-3.5 rounded-lg bg-[#0B0F17] border border-[#1E293B]">
            <div>
              <div className="text-[10px] text-[#64748B] uppercase">Quorum Threshold</div>
              <div className="text-sm font-bold text-[#38BDF8]">
                {status?.threshold ?? threshold} of {status?.total_shares ?? totalShares} shares
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#64748B] uppercase">Last Heartbeat</div>
              <div className="text-sm font-bold text-[#F1F5F9]">
                {status?.last_heartbeat_at
                  ? formatRelativeTime(status.last_heartbeat_at)
                  : 'No pulse yet'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] text-[#94A3B8] mb-1">THRESHOLD (K)</label>
              <input
                type="number"
                min={2}
                max={10}
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value) || 3)}
                className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
              />
            </div>
            <div>
              <label className="block text-[10px] text-[#94A3B8] mb-1">TOTAL SHARES (N)</label>
              <input
                type="number"
                min={threshold}
                max={16}
                value={totalShares}
                onChange={(e) => setTotalShares(Number(e.target.value) || 5)}
                className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
              />
            </div>
            <div className="flex items-end">
              <button
                type="button"
                disabled={heartbeatMutation.isPending}
                onClick={() => heartbeatMutation.mutate()}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded bg-[#38BDF8]/15 hover:bg-[#38BDF8]/25 border border-[#38BDF8]/40 text-[#38BDF8] font-semibold"
              >
                <HeartPulse className="w-3.5 h-3.5" />
                <span>Pulse</span>
              </button>
            </div>
          </div>

          {armMutation.data?.share_count !== undefined && (
            <p className="text-[#94A3B8]">
              Armed with {armMutation.data.share_count} shares. Export them once and distribute to holders.
            </p>
          )}

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              disabled={armMutation.isPending}
              onClick={() =>
                armMutation.mutate({ threshold, total_shares: totalShares })
              }
              className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#22C55E] hover:bg-[#22C55E]/90 text-[#0B0F17] font-bold"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Arm Switch</span>
            </button>
            <button
              type="button"
              disabled={!isArmed || exportMutation.isPending}
              onClick={() => exportMutation.mutate()}
              className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#131B2A] hover:bg-[#1A253A] border border-[#1E293B] text-[#F1F5F9] font-bold disabled:opacity-50"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{exportMutation.isPending ? 'Exporting...' : 'Export Shares (once)'}</span>
            </button>
            <textarea
              value={disarmShares}
              onChange={(e) => setDisarmShares(e.target.value)}
              placeholder="Shares, one per line"
              rows={2}
              className="flex-1 px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9] text-xs font-mono"
            />
            <button
              type="button"
              disabled={disarmMutation.isPending || !disarmShares.trim()}
              onClick={() =>
                disarmMutation.mutate(disarmShares.split('\n').map((s) => s.trim()).filter(Boolean))
              }
              className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#0B0F17] hover:bg-[#1E293B] border border-[#1E293B] text-[#F1F5F9] font-semibold"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>Disarm</span>
            </button>
          </div>
        </div>

        <form
          onSubmit={handleRecover}
          className="lg:col-span-6 p-5 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-4 text-xs"
        >
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#38BDF8]" />
            <h2 className="text-sm font-bold text-[#F1F5F9]">Shamir Share Reconstruction</h2>
          </div>

          <p className="text-[11px] text-[#94A3B8]">
            Enter at least {status?.threshold ?? threshold} share tokens (one share per line) to
            reconstruct the protected secret.
          </p>

          <textarea
            rows={5}
            value={sharesText}
            onChange={(e) => setSharesText(e.target.value)}
            placeholder="share-1:hex-or-base64...&#10;share-2:hex-or-base64...&#10;share-3:hex-or-base64..."
            className="w-full p-3 rounded-lg bg-[#0B0F17] border border-[#1E293B] focus:border-[#38BDF8] focus:outline-none text-[#F1F5F9]"
          />

          <button
            type="submit"
            disabled={recoverMutation.isPending || !sharesText.trim()}
            className="w-full py-2.5 rounded-lg bg-[#38BDF8] hover:bg-[#38BDF8]/90 disabled:opacity-50 text-[#0B0F17] font-bold"
          >
            {recoverMutation.isPending ? 'Reconstructing...' : 'Reconstruct Secret'}
          </button>

          {recoveredSecret && (
            <div className="p-3 rounded-lg bg-[#0B0F17] border border-[#22C55E]/40 text-[#22C55E] break-all">
              <div className="text-[10px] uppercase text-[#94A3B8] mb-1">Reconstructed Output</div>
              {recoveredSecret}
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
