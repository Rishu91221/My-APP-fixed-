import React, { useMemo, useState } from 'react';
import { Camera } from 'lucide-react';
import { useCreateTask } from '@/hooks/useTasks';
import { useStreamStore } from '@/store/streamStore';
import { CommandResultView } from '@/components/devices/ResultViewers';
import { CameraFeedPlayer } from '@/components/streams/CameraFeedPlayer';
import { WorkspaceCard } from './DeviceWorkspaceShell';

type Props = {
  deviceId: string;
  disabled?: boolean;
  onStartStream: (opts?: { facing?: string; interval_ms?: number }) => Promise<void>;
  onStopStream: () => Promise<void>;
  streamBusy?: boolean;
};

export function CameraWorkspace({
  deviceId,
  disabled,
  onStartStream,
  onStopStream,
  streamBusy,
}: Props) {
  const createTask = useCreateTask();
  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const [intervalMs, setIntervalMs] = useState(400);
  const [videoSec, setVideoSec] = useState(8);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const channel = useStreamStore((s) => s.channels.camera ?? { frames: [], active: false });
  const commandResults = useStreamStore((s) => s.commandResults ?? []);

  const cameraResults = useMemo(
    () =>
      commandResults
        .filter(
          (r: any) =>
            r?.device_id === deviceId &&
            ['camera_capture', 'camera_video', 'camera_stream'].includes(String(r?.capability || ''))
        )
        .slice(0, 12),
    [commandResults, deviceId]
  );

  const run = async (capability: string, payload: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await createTask.mutateAsync({
        device_id: deviceId,
        capability,
        priority: 8,
        payload: { facing, auto_prompt_permission: true, ...payload },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Camera command failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 font-mono">
      <WorkspaceCard
        title="Live camera stream"
        subtitle="Real-time JPEG frames — choose front or back lens"
        actions={
          <>
            <select
              value={facing}
              onChange={(e) => setFacing(e.target.value as 'back' | 'front')}
              className="px-2 py-1.5 rounded bg-[#0B0F17] border border-[#1E293B] text-[11px] text-[#F1F5F9]"
            >
              <option value="back">Back camera</option>
              <option value="front">Front camera</option>
            </select>
            <select
              value={intervalMs}
              onChange={(e) => setIntervalMs(Number(e.target.value))}
              className="px-2 py-1.5 rounded bg-[#0B0F17] border border-[#1E293B] text-[11px] text-[#F1F5F9]"
            >
              <option value={250}>~4 fps</option>
              <option value={400}>~2.5 fps</option>
              <option value={700}>~1.5 fps</option>
              <option value={1000}>1 fps</option>
            </select>
            <button
              type="button"
              disabled={disabled || streamBusy}
              onClick={() => void onStartStream({ facing, interval_ms: intervalMs })}
              className="px-3 py-1.5 rounded-lg bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[11px] text-[#38BDF8] font-semibold disabled:opacity-40"
            >
              {channel.active ? 'Restart stream' : 'Start live'}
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
        <CameraFeedPlayer frames={channel.frames || []} active={!!channel.active} />
        <p className="mt-2 text-[10px] text-[#64748B]">
          Active lens: <span className="text-[#E2E8F0]">{facing}</span>
          {channel.active ? ' · streaming' : ' · idle'}
          {channel.frames?.length ? ` · ${channel.frames.length} frames buffered` : ''}
        </p>
      </WorkspaceCard>

      <WorkspaceCard
        title="Snapshot"
        subtitle="Single JPEG (up to ~45s on cold start)"
        actions={
          <button
            type="button"
            disabled={disabled || busy}
            onClick={() => void run('camera_capture', { quality: 85, timeout_ms: 45000 })}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#22C55E]/15 border border-[#22C55E]/40 text-[11px] text-[#22C55E] font-semibold disabled:opacity-40"
          >
            <Camera className="w-3.5 h-3.5" />
            {busy ? 'Working…' : 'Take photo'}
          </button>
        }
      >
        {error && (
          <div className="mb-3 text-[11px] text-[#F43F5E] border border-[#F43F5E]/30 rounded-lg p-2">{error}</div>
        )}
        <p className="text-[10px] text-[#64748B] mb-2">Uses selected lens: {facing}</p>
      </WorkspaceCard>

      <WorkspaceCard
        title="Video clip"
        subtitle="MP4 recording — plays in-dashboard when returned"
        actions={
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={3}
              max={60}
              value={videoSec}
              onChange={(e) => setVideoSec(Number(e.target.value) || 8)}
              className="w-16 px-2 py-1.5 rounded bg-[#0B0F17] border border-[#1E293B] text-[11px] text-[#F1F5F9]"
            />
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => void run('camera_video', { duration_sec: videoSec, facing })}
              className="px-3 py-1.5 rounded-lg bg-[#C084FC]/15 border border-[#C084FC]/40 text-[11px] text-[#C084FC] font-semibold disabled:opacity-40"
            >
              Record video
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          {cameraResults.length === 0 ? (
            <div className="text-[11px] text-[#64748B] py-6 text-center">
              Photos and videos appear here as real media — not JSON.
            </div>
          ) : (
            cameraResults.map((r: any, i: number) => (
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
