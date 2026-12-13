import React, { useMemo, useState } from 'react';
import { RefreshCw, Smartphone } from 'lucide-react';
import { useCreateTask } from '@/hooks/useTasks';
import { useStreamStore } from '@/store/streamStore';
import { CommandResultView } from '@/components/devices/ResultViewers';
import { WorkspaceCard } from './DeviceWorkspaceShell';

type Props = { deviceId: string; disabled?: boolean };

export function InfoWorkspace({ deviceId, disabled }: Props) {
  const createTask = useCreateTask();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const commandResults = useStreamStore((s) => s.commandResults ?? []);
  const infoResults = useMemo(
    () =>
      commandResults
        .filter(
          (r: any) =>
            r?.device_id === deviceId &&
            ['device_info', 'battery_status', 'network', 'telephony_info', 'storage_stats', 'sys_stats', 'memory_info'].includes(
              String(r?.capability || '')
            )
        )
        .slice(0, 10),
    [commandResults, deviceId]
  );

  const run = async (capability: string) => {
    setBusy(true);
    setError(null);
    try {
      await createTask.mutateAsync({
        device_id: deviceId,
        capability,
        priority: 5,
        payload: {},
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 font-mono">
      <WorkspaceCard
        title="Device intelligence"
        subtitle="Structured cards — never a raw JSON dump"
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => void run('device_info')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[11px] text-[#38BDF8] font-semibold disabled:opacity-40"
            >
              <Smartphone className="w-3.5 h-3.5" />
              Refresh info
            </button>
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => void run('battery_status')}
              className="px-3 py-1.5 rounded-lg border border-[#1E293B] text-[11px] text-[#F1F5F9] disabled:opacity-40"
            >
              Battery
            </button>
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => void run('network')}
              className="px-3 py-1.5 rounded-lg border border-[#1E293B] text-[11px] text-[#F1F5F9] disabled:opacity-40"
            >
              Network
            </button>
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => void run('storage_stats')}
              className="px-3 py-1.5 rounded-lg border border-[#1E293B] text-[11px] text-[#F1F5F9] disabled:opacity-40"
            >
              Storage
            </button>
          </div>
        }
      >
        {error && (
          <div className="mb-3 text-[11px] text-[#F43F5E] border border-[#F43F5E]/30 rounded-lg p-2">{error}</div>
        )}
        {infoResults.length === 0 ? (
          <div className="text-[11px] text-[#64748B] py-10 text-center">
            Tap <strong className="text-[#E2E8F0]">Refresh info</strong> to load a card layout of model, OS, battery, and more.
          </div>
        ) : (
          <div className="space-y-4">
            {infoResults.map((r: any, i: number) => (
              <div key={r.seq ?? i}>
                <div className="text-[10px] text-[#64748B] mb-1 flex justify-between">
                  <span>{r.capability}</span>
                  <span>{r.timestamp ? new Date(r.timestamp).toLocaleString() : ''}</span>
                </div>
                <CommandResultView result={r.result ?? r} />
              </div>
            ))}
          </div>
        )}
      </WorkspaceCard>
    </div>
  );
}
