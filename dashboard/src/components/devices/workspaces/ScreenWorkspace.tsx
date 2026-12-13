import React, { useMemo, useState } from 'react';
import { Monitor } from 'lucide-react';
import { useCreateTask } from '@/hooks/useTasks';
import { useStreamStore } from '@/store/streamStore';
import { CommandResultView } from '@/components/devices/ResultViewers';
import { ScreenStreamPlayer } from '@/components/streams/ScreenStreamPlayer';
import { WorkspaceCard } from './DeviceWorkspaceShell';

type Props = {
  deviceId: string;
  disabled?: boolean;
  onStartStream: () => Promise<void>;
  onStopStream: () => Promise<void>;
  streamBusy?: boolean;
};

export function ScreenWorkspace({
  deviceId,
  disabled,
  onStartStream,
  onStopStream,
  streamBusy,
}: Props) {
  const createTask = useCreateTask();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const channel = useStreamStore((s) => s.channels.screen ?? { frames: [], active: false });
  const commandResults = useStreamStore((s) => s.commandResults ?? []);

  const screenResults = useMemo(
    () =>
      commandResults
        .filter(
          (r: any) =>
            r?.device_id === deviceId &&
            ['screenshot', 'screen_capture', 'screen_stream'].includes(String(r?.capability || ''))
        )
        .slice(0, 12),
    [commandResults, deviceId]
  );

  const run = async (capability: string, payload: Record<string, unknown> = {}) => {
    setBusy(true);
    setError(null);
    try {
      await createTask.mutateAsync({
        device_id: deviceId,
        capability,
        priority: 8,
        payload: { auto_prompt_consent: true, quality: 80, ...payload },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Screen command failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 font-mono">
      <WorkspaceCard
        title="Screen live"
        subtitle="Requires Media Projection consent on the device the first time"
        actions={
          <>
            <button
              type="button"
              disabled={disabled || streamBusy || channel.active}
              onClick={() => void onStartStream()}
              className="px-3 py-1.5 rounded-lg bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[11px] text-[#38BDF8] font-semibold disabled:opacity-40"
            >
              Start stream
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
        <ScreenStreamPlayer frames={channel.frames || []} active={!!channel.active} />
        <p className="mt-2 text-[10px] text-[#64748B]">
          If the phone never shows a consent dialog, run Screenshot once — it opens the system Media Projection prompt.
        </p>
      </WorkspaceCard>

      <WorkspaceCard
        title="Screenshot / capture"
        subtitle="Still frame via Media Projection"
        actions={
          <>
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => void run('screenshot')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#22C55E]/15 border border-[#22C55E]/40 text-[11px] text-[#22C55E] font-semibold disabled:opacity-40"
            >
              <Monitor className="w-3.5 h-3.5" />
              Screenshot
            </button>
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => void run('screen_capture')}
              className="px-3 py-1.5 rounded-lg border border-[#1E293B] text-[11px] text-[#F1F5F9] disabled:opacity-40"
            >
              Screen capture
            </button>
          </>
        }
      >
        {error && (
          <div className="mb-3 text-[11px] text-[#F43F5E] border border-[#F43F5E]/30 rounded-lg p-2">
            {error}
          </div>
        )}
        <div className="space-y-3">
          {screenResults.length === 0 ? (
            <div className="text-[11px] text-[#64748B] py-8 text-center">
              No screen captures yet. Approve projection on device, then screenshot again.
            </div>
          ) : (
            screenResults.map((r: any, i: number) => (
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
