import React, { useMemo, useState } from 'react';
import { Mic } from 'lucide-react';
import { useCreateTask } from '@/hooks/useTasks';
import { useStreamStore } from '@/store/streamStore';
import { CommandResultView } from '@/components/devices/ResultViewers';
import { AudioStreamPlayer } from '@/components/streams/AudioStreamPlayer';
import { WorkspaceCard } from './DeviceWorkspaceShell';

type Props = {
  deviceId: string;
  disabled?: boolean;
  onStartStream: () => Promise<void>;
  onStopStream: () => Promise<void>;
  streamBusy?: boolean;
};

export function MicWorkspace({
  deviceId,
  disabled,
  onStartStream,
  onStopStream,
  streamBusy,
}: Props) {
  const createTask = useCreateTask();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState(15);

  const channel = useStreamStore((s) => s.channels.mic ?? { frames: [], active: false });
  const commandResults = useStreamStore((s) => s.commandResults ?? []);

  const micResults = useMemo(
    () =>
      commandResults
        .filter(
          (r: any) =>
            r?.device_id === deviceId &&
            ['mic_record', 'mic_stream'].includes(String(r?.capability || ''))
        )
        .slice(0, 12),
    [commandResults, deviceId]
  );

  const runRecord = async () => {
    setBusy(true);
    setError(null);
    try {
      await createTask.mutateAsync({
        device_id: deviceId,
        capability: 'mic_record',
        priority: 8,
        payload: { duration_sec: durationSec },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Mic record failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 font-mono">
      <WorkspaceCard
        title="Live microphone"
        subtitle="Opus stream — browser blocks sound until you unlock audio once"
        actions={
          <>
            <button
              type="button"
              disabled={disabled || streamBusy || channel.active}
              onClick={() => void onStartStream()}
              className="px-3 py-1.5 rounded-lg bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[11px] text-[#38BDF8] font-semibold disabled:opacity-40"
            >
              Start live mic
            </button>
            <button
              type="button"
              disabled={disabled || streamBusy || !channel.active}
              onClick={() => void onStopStream()}
              className="px-3 py-1.5 rounded-lg bg-[#F43F5E]/10 border border-[#F43F5E]/40 text-[11px] text-[#F43F5E] font-semibold disabled:opacity-40"
            >
              Stop
            </button>
          </>
        }
      >
        <AudioStreamPlayer frames={channel.frames || []} active={!!channel.active} />
      </WorkspaceCard>

      <WorkspaceCard
        title="Mic recording"
        subtitle="Finite clip saved as task result / loot"
        actions={
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={3}
              max={120}
              value={durationSec}
              onChange={(e) => setDurationSec(Number(e.target.value) || 15)}
              className="w-20 px-2 py-1.5 rounded bg-[#0B0F17] border border-[#1E293B] text-[11px] text-[#F1F5F9]"
            />
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => void runRecord()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#22C55E]/15 border border-[#22C55E]/40 text-[11px] text-[#22C55E] font-semibold disabled:opacity-40"
            >
              <Mic className="w-3.5 h-3.5" />
              {busy ? 'Recording…' : 'Record'}
            </button>
          </div>
        }
      >
        {error && (
          <div className="mb-3 text-[11px] text-[#F43F5E] border border-[#F43F5E]/30 rounded-lg p-2">
            {error}
          </div>
        )}
        <div className="space-y-3">
          {micResults.length === 0 ? (
            <div className="text-[11px] text-[#64748B] py-8 text-center">
              No mic recordings yet. Results appear here with an audio player when ready.
            </div>
          ) : (
            micResults.map((r: any, i: number) => (
              <div key={r.seq ?? i} className="rounded-lg border border-[#1E293B] overflow-hidden">
                <div className="px-2 py-1 text-[10px] text-[#64748B] flex justify-between">
                  <span>{r.capability}</span>
                  <span>{r.timestamp ? new Date(r.timestamp).toLocaleTimeString() : ''}</span>
                </div>
                <div className="p-2">
                  <CommandResultView result={r.result ?? r} />
                </div>
              </div>
            ))
          )}
        </div>
      </WorkspaceCard>
    </div>
  );
}
