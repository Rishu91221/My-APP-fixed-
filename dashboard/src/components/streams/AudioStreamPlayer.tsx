import { useEffect, useRef, useState } from 'react';
import { Mic, Volume2, AlertTriangle } from 'lucide-react';
import { OpusStreamPlayer } from '@/lib/opusPlayer';
import type { StreamFrame } from '@/types/stream';

export interface AudioStreamPlayerProps {
  frames: StreamFrame[];
  active: boolean;
}

export function AudioStreamPlayer({ frames, active }: AudioStreamPlayerProps) {
  const latest = frames[frames.length - 1];

  const playerRef = useRef<OpusStreamPlayer | null>(null);
  const lastSeqRef = useRef<number>(-1);
  const [levels, setLevels] = useState<number[]>([]);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [decodeError, setDecodeError] = useState<string | null>(null);

  const getPlayer = (): OpusStreamPlayer => {
    if (!playerRef.current) {
      playerRef.current = new OpusStreamPlayer((rms) =>
        setLevels((prev) => [...prev.slice(-23), rms]),
      );
    }
    return playerRef.current;
  };

  useEffect(() => {
    if (!active) return;
    const player = getPlayer();
    try {
      for (const frame of frames) {
        if (frame.seq <= lastSeqRef.current || !frame.data_b64) continue;
        player.pushOggPage(base64ToBytes(frame.data_b64));
        lastSeqRef.current = frame.seq;
      }
      if (frames.length > 0) setDecodeError(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setDecodeError(msg);
      console.error('Audio playback failed', e);
    }
  }, [frames, active]);

  useEffect(() => () => {
    playerRef.current?.close();
    playerRef.current = null;
    lastSeqRef.current = -1;
  }, []);

  // Reset sequence when stream stops so a new session can play from header pages again.
  useEffect(() => {
    if (!active) {
      lastSeqRef.current = -1;
      setLevels([]);
    }
  }, [active]);

  const enableAudio = async () => {
    try {
      await getPlayer().resume();
      setAudioEnabled(true);
      setDecodeError(null);
    } catch (e) {
      setDecodeError(e instanceof Error ? e.message : String(e));
    }
  };

  const recentBars = levels.map((v) => Math.max(15, Math.min(100, v * 200)));
  const sampleRate = latest?.sample_rate ?? 48000;

  return (
    <div className="aspect-video rounded-lg bg-[#0B0F17] border border-[#1E293B] p-5 flex flex-col justify-between font-mono">
      <div className="flex items-center justify-between text-xs">
        <span className="flex items-center gap-2 text-[#F1F5F9] font-semibold">
          <Mic className="w-4 h-4 text-[#38BDF8]" />
          <span>OPUS AUDIO STREAM</span>
        </span>
        <span className="text-[11px] text-[#94A3B8]">
          {latest
            ? `${sampleRate} Hz • ${frames.length} chunks`
            : active
              ? 'Listening...'
              : 'Standby'}
        </span>
      </div>

      {active && !audioEnabled && (
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={enableAudio}
            className="px-4 py-2 rounded bg-[#38BDF8] text-[#0B0F17] text-xs font-semibold"
          >
            Click to unlock live mic audio
          </button>
          <span className="text-[10px] text-[#64748B] text-center">
            Browser autoplay is blocked. Click once — frames may already be buffered but silent until unlocked.
            {frames.length > 0 ? ` ${frames.length} chunks already buffered.` : ''}
          </span>
        </div>
      )}

      {decodeError && (
        <div className="flex items-center gap-2 text-[11px] text-[#F43F5E]">
          <AlertTriangle className="w-3.5 h-3.5" />
          <span className="truncate">{decodeError}</span>
        </div>
      )}

      <div className="h-28 flex items-end justify-center gap-1 px-4">
        {recentBars.length > 0 ? (
          recentBars.map((pct, idx) => (
            <div
              key={idx}
              className="w-2 rounded-t bg-[#38BDF8]/80 transition-all duration-100"
              style={{ height: `${pct}%` }}
            />
          ))
        ) : (
          <div className="flex items-center gap-2 text-xs text-[#64748B]">
            <Volume2 className="w-4 h-4" />
            <span>
              {active
                ? audioEnabled
                  ? 'Waiting for audio packets...'
                  : 'Chunks buffering — enable audio to hear them'
                : 'Audio channel idle'}
            </span>
          </div>
        )}
      </div>

      <div className="text-[10px] text-[#64748B] truncate">
        {latest
          ? `Latest packet seq #${latest.seq} • ${latest.timestamp}${audioEnabled ? ' • unlocked' : ' • muted until Enable audio'}`
          : 'No audio frames buffered'}
      </div>
    </div>
  );
}

function base64ToBytes(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}
