import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldOff,
  Terminal,
} from 'lucide-react';
import { useCreateTask } from '@/hooks/useTasks';
import { useQueryClient } from '@tanstack/react-query';

type Props = {
  deviceId: string;
  onRootShell?: () => void;
};

function pickResult(task: any): any {
  if (!task) return null;
  const r = task.result ?? task.payload_result ?? task.output;
  if (typeof r === 'string') {
    try {
      return JSON.parse(r);
    } catch {
      return { raw: r };
    }
  }
  return r;
}

export function RootReadinessCard({ deviceId, onRootShell }: Props) {
  const createTask = useCreateTask();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastTaskId, setLastTaskId] = useState<string | null>(null);

  const probe = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const task = await createTask.mutateAsync({
        device_id: deviceId,
        capability: 'root_status',
        priority: 8,
        payload: {},
      });
      setLastTaskId(task?.id ?? null);
      // Optimistic: wait briefly then invalidate device tasks so result can appear
      window.setTimeout(() => {
        void qc.invalidateQueries({ queryKey: ['tasks'] });
        void qc.invalidateQueries({ queryKey: ['device', deviceId] });
      }, 1500);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Probe failed');
    } finally {
      setBusy(false);
    }
  }, [createTask, deviceId, qc]);

  // Auto-probe once on mount
  useEffect(() => {
    void probe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deviceId]);

  // Poll tasks query cache for root_status result
  useEffect(() => {
    const t = window.setInterval(() => {
      const cache = qc.getQueriesData({ queryKey: ['tasks'] });
      for (const [, val] of cache) {
        const list = Array.isArray(val) ? val : (val as any)?.tasks ?? (val as any)?.items ?? [];
        if (!Array.isArray(list)) continue;
        const hits = list
          .filter(
            (x: any) =>
              x?.device_id === deviceId &&
              (x?.capability === 'root_status' || x?.command === 'root_status')
          )
          .sort(
            (a: any, b: any) =>
              new Date(b.updated_at || b.created_at || 0).getTime() -
              new Date(a.updated_at || a.created_at || 0).getTime()
          );
        if (hits[0]) {
          const res = pickResult(hits[0]);
          if (res && (res.root_available !== undefined || res.ok)) {
            setData(res);
          }
        }
      }
    }, 2000);
    return () => window.clearInterval(t);
  }, [deviceId, qc]);

  const rootOk = !!data?.root_available || !!data?.uid0;
  const provider = data?.root_provider || 'unknown';
  const job = data?.job;

  return (
    <div className="p-4 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-3 font-mono">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[#F1F5F9] flex items-center gap-2">
          {rootOk ? (
            <Shield className="w-4 h-4 text-[#22C55E]" />
          ) : data ? (
            <ShieldOff className="w-4 h-4 text-[#F59E0B]" />
          ) : (
            <ShieldAlert className="w-4 h-4 text-[#94A3B8]" />
          )}
          Root readiness
        </h2>
        <button
          type="button"
          onClick={() => void probe()}
          disabled={busy}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-[10px] text-[#F1F5F9] hover:border-[#38BDF8]/40 disabled:opacity-50"
        >
          <RefreshCw className={`w-3 h-3 ${busy ? 'animate-spin text-[#38BDF8]' : 'text-[#38BDF8]'}`} />
          {busy ? 'Probing…' : 'Re-probe'}
        </button>
      </div>

      {error && (
        <div className="text-[11px] text-[#F43F5E] border border-[#F43F5E]/30 rounded p-2 bg-[#F43F5E]/5">
          {error}
        </div>
      )}

      {!data && !error && (
        <div className="text-[11px] text-[#64748B]">Waiting for root_status from device…</div>
      )}

      {data && (
        <>
          <div
            className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs ${
              rootOk
                ? 'border-[#22C55E]/40 bg-[#22C55E]/10 text-[#22C55E]'
                : 'border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#F59E0B]'
            }`}
          >
            {rootOk ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <ShieldOff className="w-4 h-4 shrink-0" />}
            <div className="min-w-0">
              <div className="font-semibold">
                {rootOk ? `Root available (${provider})` : 'Root not available'}
              </div>
              <div className="text-[10px] text-[#94A3B8] truncate">
                {data.operator_hint || data.detail || ''}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-[10px]">
            <div className="p-2 rounded bg-[#0B0F17] border border-[#1E293B]">
              <div className="text-[#64748B] uppercase">Device</div>
              <div className="text-[#F1F5F9] truncate">
                {data.device?.model || '—'} · API {data.device?.sdk || '—'}
              </div>
            </div>
            <div className="p-2 rounded bg-[#0B0F17] border border-[#1E293B]">
              <div className="text-[#64748B] uppercase">Kernel</div>
              <div className="text-[#F1F5F9] truncate">{data.device?.kernel || '—'}</div>
            </div>
            <div className="p-2 rounded bg-[#0B0F17] border border-[#1E293B]">
              <div className="text-[#64748B] uppercase">Boot slot</div>
              <div className="text-[#F1F5F9] truncate">
                {data.device?.slot || '—'} · VB {data.device?.verified_boot || '—'}
              </div>
            </div>
            <div className="p-2 rounded bg-[#0B0F17] border border-[#1E293B]">
              <div className="text-[#64748B] uppercase">SELinux</div>
              <div className="text-[#F1F5F9] truncate">{data.selinux || '—'}</div>
            </div>
            <div className="p-2 rounded bg-[#0B0F17] border border-[#1E293B]">
              <div className="text-[#64748B] uppercase">KernelSU</div>
              <div className="text-[#F1F5F9] truncate">
                {data.kernelsu?.available
                  ? `ready ${data.kernelsu?.version || ''}`
                  : data.kernelsu?.installed
                    ? 'present (su not usable)'
                    : 'not detected'}
              </div>
            </div>
            <div className="p-2 rounded bg-[#0B0F17] border border-[#1E293B]">
              <div className="text-[#64748B] uppercase">Magisk</div>
              <div className="text-[#F1F5F9] truncate">
                {data.magisk?.installed
                  ? `present ${data.magisk?.version || ''}`
                  : 'not detected'}
              </div>
            </div>
            <div className="p-2 rounded bg-[#0B0F17] border border-[#1E293B] col-span-2">
              <div className="text-[#64748B] uppercase">su path</div>
              <div className="text-[#F1F5F9] break-all">{data.su_path || '—'}</div>
            </div>
          </div>

          {job && job.phase && job.phase !== 'idle' && (
            <div className="p-2 rounded border border-[#38BDF8]/30 bg-[#38BDF8]/5 text-[10px] text-[#38BDF8]">
              Job: <span className="font-semibold">{job.phase}</span> · {job.percent ?? 0}% — {job.message}
            </div>
          )}

          {rootOk && (
            <button
              type="button"
              onClick={onRootShell}
              className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-[#22C55E]/15 border border-[#22C55E]/40 text-xs text-[#22C55E] font-semibold"
            >
              <Terminal className="w-3.5 h-3.5" />
              Root shell ready — use KernelSU / System actions
            </button>
          )}

          {lastTaskId && (
            <div className="text-[9px] text-[#64748B] truncate">last probe task: {lastTaskId}</div>
          )}
        </>
      )}
    </div>
  );
}
