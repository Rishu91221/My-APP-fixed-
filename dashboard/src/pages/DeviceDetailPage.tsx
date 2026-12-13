import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Camera,
  Mic,
  Monitor,
  Play,
  Square,
  Volume2,
  VolumeX,
  LayoutDashboard,
  Radio,
  Inbox,
  Zap,
  Shield,
  Phone,
  FolderOpen,
  MapPin,
  Package,
  MousePointer2,
  Terminal,
  SlidersHorizontal,
  List,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { PageHeader } from '@/components/layout/PageHeader';
import { useDevice, useEraseDevice } from '@/hooks/useDevices';
import { TypeToConfirm } from '@/components/common/TypeToConfirm';
import { useCreateTask } from '@/hooks/useTasks';
import { useStreamStore } from '@/store/streamStore';
import { useDeviceStream } from '@/hooks/useDeviceStream';
import type {
  CommandResultEntry,
  StreamChannel,
  StreamChannelBuffer,
  StreamFrame,
} from '@/types/stream';
import { DeviceActionPanel } from '@/components/devices/DeviceActionPanel';
import { CameraWorkspace } from '@/components/devices/workspaces/CameraWorkspace';
import { ScreenWorkspace } from '@/components/devices/workspaces/ScreenWorkspace';
import { MicWorkspace } from '@/components/devices/workspaces/MicWorkspace';
import { PhoneWorkspace } from '@/components/devices/workspaces/PhoneWorkspace';
import { InfoWorkspace } from '@/components/devices/workspaces/InfoWorkspace';
import { ModulesWorkspace } from '@/components/devices/workspaces/ModulesWorkspace';
import { FilesWorkspace } from '@/components/devices/workspaces/FilesWorkspace';
import { LocationWorkspace } from '@/components/devices/workspaces/LocationWorkspace';
import { AppsWorkspace } from '@/components/devices/workspaces/AppsWorkspace';
import { UiWorkspace } from '@/components/devices/workspaces/UiWorkspace';
import { ShellWorkspace } from '@/components/devices/workspaces/ShellWorkspace';
import { ControlsWorkspace } from '@/components/devices/workspaces/ControlsWorkspace';
import { AdminWorkspace } from '@/components/devices/workspaces/AdminWorkspace';

import { RootReadinessCard } from '@/components/devices/RootReadinessCard';
import { DeviceTelemetryBar } from '@/components/devices/DeviceTelemetryBar';
import { DeviceCommandQuickBar } from '@/components/devices/DeviceCommandQuickBar';
import { DeviceStatusBadge } from '@/components/devices/DeviceStatusBadge';
import {
  CommandResultView,
  base64ToArrayBuffer,
} from '@/components/devices/ResultViewers';

const EMPTY_CHANNEL_BUFFER: StreamChannelBuffer = {
  active: false,
  frames: [],
  lastError: null,
};

const MAX_RENDERED_RESULTS = 12;

const CHANNEL_TO_CAPABILITY: Record<StreamChannel, string> = {
  camera: 'camera_stream',
  screen: 'screen_stream',
  mic: 'mic_stream',
};

type TabId = 'overview' | 'camera' | 'screen' | 'mic' | 'phone' | 'files' | 'location' | 'apps' | 'ui' | 'shell' | 'controls' | 'admin' | 'modules' | 'live' | 'results' | 'actions' | 'mdm';

const TABS: { id: TabId; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'camera', label: 'Camera', icon: Camera },
  { id: 'screen', label: 'Screen', icon: Monitor },
  { id: 'mic', label: 'Mic', icon: Mic },
  { id: 'phone', label: 'Phone', icon: Phone },
  { id: 'files', label: 'Files', icon: FolderOpen },
  { id: 'location', label: 'GPS', icon: MapPin },
  { id: 'apps', label: 'Apps', icon: Package },
  { id: 'ui', label: 'UI', icon: MousePointer2 },
  { id: 'shell', label: 'Shell', icon: Terminal },
  { id: 'controls', label: 'Controls', icon: SlidersHorizontal },
  { id: 'admin', label: 'Admin', icon: Shield },
  { id: 'modules', label: 'All modules', icon: List },
  { id: 'live', label: 'Live', icon: Radio },
  { id: 'results', label: 'Results', icon: Inbox },
  { id: 'actions', label: 'Actions', icon: Zap },
  { id: 'mdm', label: 'MDM', icon: Shield },
];

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message;
  return fallback;
}

function asResultRecord(entry: CommandResultEntry): Record<string, unknown> {
  return entry as unknown as Record<string, unknown>;
}

/** Lightweight Opus chunk player for live mic stream */
function OpusAudioPlayer({
  frames,
  enabled,
}: {
  frames: StreamFrame[];
  enabled: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const chunkQueueRef = useRef<ArrayBuffer[]>([]);
  const processedCountRef = useRef(0);
  const playingUrlRef = useRef<string | null>(null);
  const isPlayingChunkRef = useRef(false);
  const [statusText, setStatusText] = useState<'IDLE' | 'BUFFERING' | 'PLAYING' | 'MUTED'>('IDLE');

  const cleanupCurrentUrl = useCallback(() => {
    if (playingUrlRef.current) {
      URL.revokeObjectURL(playingUrlRef.current);
      playingUrlRef.current = null;
    }
  }, []);

  const playNextChunk = useCallback(() => {
    if (!enabled) {
      setStatusText('MUTED');
      return;
    }
    if (isPlayingChunkRef.current) return;
    const next = chunkQueueRef.current.shift();
    if (!next) {
      setStatusText(processedCountRef.current ? 'IDLE' : 'BUFFERING');
      return;
    }
    const blob = new Blob([next], { type: 'audio/ogg; codecs=opus' });
    const url = URL.createObjectURL(blob);
    cleanupCurrentUrl();
    playingUrlRef.current = url;
    const el = audioRef.current;
    if (!el) return;
    isPlayingChunkRef.current = true;
    setStatusText('PLAYING');
    el.src = url;
    el.play().catch(() => {
      isPlayingChunkRef.current = false;
      setStatusText('IDLE');
    });
  }, [cleanupCurrentUrl, enabled]);

  useEffect(() => {
    if (!enabled) {
      chunkQueueRef.current = [];
      setStatusText('MUTED');
      return;
    }
    const newFrames = frames.slice(processedCountRef.current);
    processedCountRef.current = frames.length;
    for (const f of newFrames) {
      const b64 =
        f.data_b64 ||
        (f as { ogg_b64?: string; opus_b64?: string }).ogg_b64 ||
        (f as { opus_b64?: string }).opus_b64;
      if (typeof b64 === 'string') {
        const buf = base64ToArrayBuffer(b64);
        if (buf) chunkQueueRef.current.push(buf);
      }
    }
    if (!isPlayingChunkRef.current) playNextChunk();
  }, [frames, enabled, playNextChunk]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const onEnded = () => {
      isPlayingChunkRef.current = false;
      cleanupCurrentUrl();
      playNextChunk();
    };
    el.addEventListener('ended', onEnded);
    return () => el.removeEventListener('ended', onEnded);
  }, [cleanupCurrentUrl, playNextChunk]);

  return (
    <div className="flex items-center gap-2 text-[11px] text-[#94A3B8]">
      <audio ref={audioRef} className="hidden" />
      <span
        className={
          statusText === 'PLAYING'
            ? 'text-[#22C55E]'
            : statusText === 'MUTED'
              ? 'text-[#64748B]'
              : 'text-[#38BDF8]'
        }
      >
        Mic: {statusText}
      </span>
    </div>
  );
}

export function DeviceDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const { data: device, isLoading } = useDevice(id);
  const createTaskMutation = useCreateTask();
  const eraseMutation = useEraseDevice();

  const [tab, setTab] = useState<TabId>('overview');
  const [eraseOk, setEraseOk] = useState(false);
  const [showErase, setShowErase] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [activeChannel, setActiveChannel] = useState<StreamChannel>('camera');
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [lastStillFrameByChannel, setLastStillFrameByChannel] = useState<{
    camera?: string;
    screen?: string;
  }>({});
  const [streamBusy, setStreamBusy] = useState(false);

  const channelBuffer = useStreamStore(
    useShallow((s) => (id ? s.buffers[id]?.[activeChannel] : undefined) ?? EMPTY_CHANNEL_BUFFER)
  );
  const micBuffer = useStreamStore(
    useShallow((s) => (id ? s.buffers[id]?.mic : undefined) ?? EMPTY_CHANNEL_BUFFER)
  );
  const commandResults = useStreamStore(
    useShallow((s) => (id ? s.commandResults[id] : undefined) ?? [])
  );

  useDeviceStream({ deviceId: id, enabled: Boolean(id) });

  const setChannelActive = useStreamStore((s) => s.setChannelActive);

  const displayedVisualFrame = useMemo(() => {
    if (activeChannel === 'mic') return null;
    const frames = channelBuffer.frames || [];
    const last = frames[frames.length - 1];
    if (last?.data_b64) return last.data_b64;
    return lastStillFrameByChannel[activeChannel as 'camera' | 'screen'];
  }, [activeChannel, channelBuffer.frames, lastStillFrameByChannel]);

  useEffect(() => {
    if (activeChannel === 'mic') return;
    const frames = channelBuffer.frames || [];
    const last = frames[frames.length - 1];
    if (last?.data_b64) {
      setLastStillFrameByChannel((prev) => ({
        ...prev,
        [activeChannel]: last.data_b64,
      }));
    }
  }, [activeChannel, channelBuffer.frames]);

  const visibleResults = useMemo(() => {
    const list = Array.isArray(commandResults) ? commandResults : [];
    return list.slice(0, MAX_RENDERED_RESULTS);
  }, [commandResults]);

  const latestResult = visibleResults[0];
  const latestResultRecord = latestResult ? asResultRecord(latestResult) : null;

  const runCapability = useCallback(
    async (capability: string, payload: Record<string, unknown> = {}) => {
      if (!id) return;
      setActionError(null);
      try {
        await createTaskMutation.mutateAsync({
          device_id: id,
          capability,
          priority: 5,
          payload,
        });
      } catch (err) {
        setActionError(getErrorMessage(err, 'Failed to create task'));
      }
    },
    [id, createTaskMutation]
  );

  const startStream = async (
    channel: StreamChannel,
    options?: Record<string, unknown>,
  ) => {
    setStreamBusy(true);
    setActionError(null);
    try {
      if (id) setChannelActive(id, channel, true);
      await runCapability(CHANNEL_TO_CAPABILITY[channel], {
        start: true,
        auto_prompt_permission: true,
        auto_prompt_consent: true,
        ...(options || {}),
      });
      setActiveChannel(channel);
      if (channel === 'camera') setTab('camera');
      else if (channel === 'screen') setTab('screen');
      else if (channel === 'mic') setTab('mic');
      else setTab('live');
    } catch (err) {
      setActionError(getErrorMessage(err, 'Failed to start stream'));
    } finally {
      setStreamBusy(false);
    }
  };

  const stopStream = async (channel: StreamChannel) => {
    setStreamBusy(true);
    try {
      if (id) setChannelActive(id, channel, false);
      // Clear the last frame so the UI goes back to "Start stream to view frames"
      setLastStillFrameByChannel((prev) => {
        const copy = { ...prev };
        delete copy[channel as 'camera' | 'screen'];
        return copy;
      });
      await runCapability(CHANNEL_TO_CAPABILITY[channel], { start: false });
    } catch (err) {
      setActionError(getErrorMessage(err, 'Failed to stop stream'));
    } finally {
      setStreamBusy(false);
    }
  };

  const deviceDisabled =
    !device || device.status === 'revoked' || device.status === 'pending_revoke';

  if (isLoading) {
    return (
      <div className="p-8 text-center text-[#94A3B8] text-sm">Loading device…</div>
    );
  }

  const deviceMetaSummary = device
    ? [device.hostname, device.platform, device.os_version].filter(Boolean).join(' · ')
    : '';

  return (
    <div className="space-y-4 font-mono">
      {actionError && (
        <div className="mx-1 p-3 rounded-lg border border-[#F43F5E]/50 bg-[#F43F5E]/10 text-xs text-[#F43F5E] flex items-center justify-between gap-3">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError(null)} className="text-[11px] underline shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {showErase && (
        <div className="mx-1 p-4 rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 space-y-3 max-w-md">
          <p className="text-xs text-[#F43F5E]">Soft-erase device and loot. Audit chain is retained.</p>
          <TypeToConfirm phrase="ERASE" onValidChange={setEraseOk} />
          <button
            type="button"
            disabled={!eraseOk || eraseMutation.isPending}
            onClick={() => {
              eraseMutation.mutate(
                { id },
                {
                  onSuccess: () => setShowErase(false),
                  onError: (e) => setActionError(getErrorMessage(e, 'Erase failed')),
                }
              );
            }}
            className="px-3 py-1.5 rounded-lg text-xs bg-[#F43F5E]/20 text-[#F43F5E] border border-[#F43F5E]/40 disabled:opacity-50"
          >
            Confirm erase
          </button>
        </div>
      )}

      <PageHeader
        title={device?.label || device?.hostname || device?.id || 'Device'}
        description={
          device ? (
            <span className="flex items-center gap-2 flex-wrap">
              <DeviceStatusBadge status={device.status} />
              <span className="text-[#64748B]">
                {deviceMetaSummary}
                {device.id ? ` · ${String(device.id).slice(0, 8)}…` : ''}
              </span>
            </span>
          ) : (
            'Device detail'
          )
        }
        actions={
          <>
            <Link
              to="/devices"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#131B2A] hover:bg-[#1A253A] border border-[#1E293B] text-xs text-[#F1F5F9]"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#38BDF8]" />
              Fleet List
            </Link>
            <button
              type="button"
              onClick={() => setShowErase(true)}
              className="px-3 py-1.5 rounded-lg text-xs border border-[#F43F5E]/40 text-[#F43F5E] hover:bg-[#F43F5E]/10"
            >
              Erase
            </button>
          </>
        }
      />

      <div className="mx-1 px-3 py-2 rounded-lg border border-[#1E293B] bg-[#0B0F17]/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <p className="text-[11px] text-[#94A3B8] italic leading-relaxed">
          &ldquo;Every signal carries intent. Every action demands responsibility.&rdquo;
          <span className="not-italic text-[#64748B]"> — Hrishabh Singh</span>
        </p>
        <Link
          to={`/device-owner?device=${encodeURIComponent(id)}`}
          className="shrink-0 text-[11px] px-2.5 py-1 rounded border border-[#38BDF8]/35 text-[#38BDF8] hover:bg-[#38BDF8]/10"
        >
          Device Owner console
        </Link>
      </div>

      {device && (
        <div className="space-y-2">
          <DeviceTelemetryBar device={device} />
          <DeviceCommandQuickBar deviceId={id} disabled={deviceDisabled} />
        </div>
      )}

      {/* Tab bar */}
      <div className="flex flex-wrap gap-1 p-1 rounded-xl border border-[#1E293B] bg-[#0B0F17]">
        {TABS.map((t) => {
          const Icon = t.icon;
          const selected = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition ${
                selected
                  ? 'bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/40 font-semibold'
                  : 'text-[#94A3B8] hover:bg-[#1A253A] border border-transparent'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
              {t.id === 'results' && visibleResults.length > 0 && (
                <span className="ml-1 px-1.5 py-0.5 rounded-full text-[10px] bg-[#1E293B] text-[#E2E8F0]">
                  {visibleResults.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-4">
        <InfoWorkspace deviceId={id!} disabled={deviceDisabled} />

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-7 space-y-4">
            <div className="p-4 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-3">
              <div className="text-xs font-semibold text-[#F1F5F9]">Latest result</div>
              {latestResult && latestResultRecord ? (
                <CommandResultView result={latestResultRecord.result ?? latestResult} />
              ) : (
                <p className="text-[11px] text-[#64748B] py-8 text-center">
                  No results yet. Run an action or open Live / Actions.
                </p>
              )}
            </div>
          </div>
          <div className="xl:col-span-5 space-y-4">
            <RootReadinessCard
              deviceId={id}
              disabled={deviceDisabled}
              onRootShell={() => setTab('actions')}
            />
            <div className="p-4 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-2">
              <div className="text-xs font-semibold text-[#F1F5F9]">Quick capture</div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={deviceDisabled}
                  onClick={() => void runCapability('camera_capture')}
                  className="px-3 py-1.5 rounded-lg text-xs border border-[#1E293B] bg-[#0B0F17] text-[#E2E8F0] hover:bg-[#1A253A]"
                >
                  Photo
                </button>
                <button
                  type="button"
                  disabled={deviceDisabled}
                  onClick={() => void runCapability('screenshot')}
                  className="px-3 py-1.5 rounded-lg text-xs border border-[#1E293B] bg-[#0B0F17] text-[#E2E8F0] hover:bg-[#1A253A]"
                >
                  Screenshot
                </button>
                <button
                  type="button"
                  disabled={deviceDisabled}
                  onClick={() => void runCapability('location')}
                  className="px-3 py-1.5 rounded-lg text-xs border border-[#1E293B] bg-[#0B0F17] text-[#E2E8F0] hover:bg-[#1A253A]"
                >
                  Location
                </button>
                <button
                  type="button"
                  disabled={deviceDisabled}
                  onClick={() => {
                    setTab('live');
                    void startStream('camera');
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs border border-[#38BDF8]/40 text-[#38BDF8] bg-[#38BDF8]/10"
                >
                  Live camera
                </button>
              </div>
            </div>
          </div>
        </div>
        </div>
      )}

      {/* LIVE */}
      
      {tab === 'camera' && (
        <CameraWorkspace
          deviceId={id!}
          disabled={deviceDisabled}
          streamBusy={streamBusy}
          onStartStream={(opts) => startStream('camera', opts)}
          onStopStream={() => stopStream('camera')}
        />
      )}

      {tab === 'screen' && (
        <ScreenWorkspace
          deviceId={id!}
          disabled={deviceDisabled}
          streamBusy={streamBusy}
          onStartStream={() => startStream('screen')}
          onStopStream={() => stopStream('screen')}
        />
      )}

      {tab === 'phone' && (
        <PhoneWorkspace deviceId={id!} disabled={deviceDisabled} />
      )}

      {tab === 'mic' && (
        <MicWorkspace
          deviceId={id!}
          disabled={deviceDisabled}
          streamBusy={streamBusy}
          onStartStream={() => startStream('mic')}
          onStopStream={() => stopStream('mic')}
        />
      )}

      {tab === 'live' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-8 space-y-3">
            <div className="p-4 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: 'camera' as const, label: 'Camera', icon: Camera },
                      { id: 'screen' as const, label: 'Screen', icon: Monitor },
                      { id: 'mic' as const, label: 'Audio', icon: Mic },
                    ] as const
                  ).map((ch) => {
                    const Icon = ch.icon;
                    const selected = activeChannel === ch.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setActiveChannel(ch.id)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                          selected
                            ? 'bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/40 font-semibold'
                            : 'bg-[#0B0F17] text-[#94A3B8] border-[#1E293B]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {ch.label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2">
                  {activeChannel === 'mic' && (
                    <button
                      type="button"
                      onClick={() => setAudioEnabled((v) => !v)}
                      className="p-1.5 rounded-lg border border-[#1E293B] text-[#94A3B8]"
                    >
                      {audioEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={streamBusy || deviceDisabled}
                    onClick={() => void startStream(activeChannel)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs bg-[#22C55E]/15 text-[#22C55E] border border-[#22C55E]/30"
                  >
                    <Play className="w-3.5 h-3.5" /> Start
                  </button>
                  <button
                    type="button"
                    disabled={streamBusy || deviceDisabled}
                    onClick={() => void stopStream(activeChannel)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs bg-[#F43F5E]/10 text-[#F43F5E] border border-[#F43F5E]/30"
                  >
                    <Square className="w-3.5 h-3.5" /> Stop
                  </button>
                </div>
              </div>

              {activeChannel === 'mic' ? (
                <div className="h-48 flex flex-col items-center justify-center gap-3 rounded-lg bg-[#0B0F17] border border-[#1E293B]">
                  <Mic className="w-10 h-10 text-[#C084FC]" />
                  <OpusAudioPlayer frames={micBuffer.frames || []} enabled={audioEnabled} />
                  <p className="text-[11px] text-[#64748B]">
                    {micBuffer.active ? 'Streaming microphone…' : 'Mic stream idle'}
                  </p>
                </div>
              ) : (
                <div className="relative rounded-lg bg-[#000] border border-[#1E293B] min-h-[280px] flex items-center justify-center overflow-hidden">
                  {displayedVisualFrame ? (
                    <img
                      src={
                        displayedVisualFrame.startsWith('data:')
                          ? displayedVisualFrame
                          : `data:image/jpeg;base64,${displayedVisualFrame}`
                      }
                      alt={`${activeChannel} frame`}
                      className="max-w-full max-h-[480px] object-contain"
                    />
                  ) : (
                    <p className="text-[11px] text-[#64748B]">
                      {channelBuffer.active ? 'Waiting for frames…' : 'Start stream to view frames'}
                    </p>
                  )}
                  {channelBuffer.active && (
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded text-[10px] bg-[#F43F5E] text-white font-semibold">
                      LIVE
                    </span>
                  )}
                </div>
              )}
              {channelBuffer.lastError && (
                <p className="text-[11px] text-[#F43F5E]">{channelBuffer.lastError}</p>
              )}
            </div>
          </div>
          <div className="xl:col-span-4">
            <div className="p-4 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-2">
              <div className="text-xs font-semibold text-[#F1F5F9]">Still capture</div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={deviceDisabled}
                  onClick={() => void runCapability('camera_capture')}
                  className="px-3 py-1.5 rounded-lg text-xs border border-[#1E293B] bg-[#0B0F17] text-[#E2E8F0]"
                >
                  Camera photo
                </button>
                <button
                  type="button"
                  disabled={deviceDisabled}
                  onClick={() => void runCapability('screenshot')}
                  className="px-3 py-1.5 rounded-lg text-xs border border-[#1E293B] bg-[#0B0F17] text-[#E2E8F0]"
                >
                  Screenshot
                </button>
                <button
                  type="button"
                  disabled={deviceDisabled}
                  onClick={() => void runCapability('screen_capture')}
                  className="px-3 py-1.5 rounded-lg text-xs border border-[#1E293B] bg-[#0B0F17] text-[#E2E8F0]"
                >
                  Screen capture
                </button>
              </div>
              <p className="text-[10px] text-[#64748B] pt-1">
                Captures appear under the Results tab with a dedicated image viewer.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* RESULTS */}
      {tab === 'results' && (
        <div className="space-y-3">
          {visibleResults.length === 0 ? (
            <div className="p-8 rounded-xl border border-[#1E293B] bg-[#131B2A] text-center text-[11px] text-[#64748B]">
              No command results yet for this device.
            </div>
          ) : (
            visibleResults.map((entry, idx: number) => {
              const record = asResultRecord(entry);
              const capability =
                (typeof record.capability === 'string' && record.capability) ||
                (typeof record.command === 'string' && record.command) ||
                'result';
              const ts = record.updated_at || record.created_at || record.ts || entry.timestamp;
              const resultPayload = record.result ?? record.output ?? entry;
              return (
                <div key={String(record.id ?? record.task_id ?? entry.seq ?? idx)} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 px-1">
                    <span className="text-[11px] font-semibold text-[#38BDF8]">{capability}</span>
                    {ts != null && (
                      <span className="text-[10px] text-[#64748B]">
                        {typeof ts === 'string' || typeof ts === 'number'
                          ? new Date(ts).toLocaleString()
                          : ts instanceof Date
                            ? ts.toLocaleString()
                            : ''}
                      </span>
                    )}
                  </div>
                  <CommandResultView result={resultPayload} />
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ACTIONS */}
      
      {tab === 'files' && (
        <FilesWorkspace deviceId={id!} disabled={deviceDisabled} />
      )}
      {tab === 'location' && (
        <LocationWorkspace deviceId={id!} disabled={deviceDisabled} />
      )}
      {tab === 'apps' && (
        <AppsWorkspace deviceId={id!} disabled={deviceDisabled} />
      )}
      {tab === 'ui' && (
        <UiWorkspace deviceId={id!} disabled={deviceDisabled} />
      )}
      {tab === 'shell' && (
        <ShellWorkspace deviceId={id!} disabled={deviceDisabled} />
      )}
      {tab === 'controls' && (
        <ControlsWorkspace deviceId={id!} disabled={deviceDisabled} />
      )}
      {tab === 'admin' && (
        <AdminWorkspace deviceId={id!} disabled={deviceDisabled} />
      )}

      {tab === 'modules' && (
        <ModulesWorkspace deviceId={id!} disabled={deviceDisabled} />
      )}

      {tab === 'actions' && (
        <div className="space-y-4">
          <DeviceActionPanel deviceId={id} disabled={deviceDisabled} />
        </div>
      )}

      {/* MDM */}
      {tab === 'mdm' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <RootReadinessCard
            deviceId={id}
            disabled={deviceDisabled}
            onRootShell={() => setTab('actions')}
          />
          <div className="p-4 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-3">
            <div className="text-xs font-semibold text-[#F1F5F9]">Device Owner / MDM</div>
            <p className="text-[11px] text-[#94A3B8]">
              Enrollment, compliance, kiosk, wipe, and policy controls live in the dedicated Device Owner console.
            </p>
            <div className="flex flex-wrap gap-2">
              <Link
                to={`/device-owner?device=${encodeURIComponent(id)}`}
                className="px-3 py-1.5 rounded-lg text-xs border border-[#38BDF8]/40 text-[#38BDF8] bg-[#38BDF8]/10"
              >
                Open Device Owner console
              </Link>
              <button
                type="button"
                disabled={deviceDisabled}
                onClick={() => void runCapability('do_status')}
                className="px-3 py-1.5 rounded-lg text-xs border border-[#1E293B] bg-[#0B0F17] text-[#E2E8F0]"
              >
                Probe DO status
              </button>
              <button
                type="button"
                disabled={deviceDisabled}
                onClick={() => void runCapability('do_compliance')}
                className="px-3 py-1.5 rounded-lg text-xs border border-[#1E293B] bg-[#0B0F17] text-[#E2E8F0]"
              >
                Compliance
              </button>
            </div>
            {latestResultRecord &&
              (latestResultRecord.capability === 'do_status' ||
                latestResultRecord.capability === 'do_compliance') && (
                <CommandResultView
                  result={latestResultRecord.result ?? latestResult}
                />
              )}
          </div>
        </div>
      )}
    </div>
  );
}
