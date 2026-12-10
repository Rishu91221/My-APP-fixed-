import { Play, Square, Trash2 } from 'lucide-react';
import type { StreamChannel, StreamQuality } from '@/types/stream';

export interface StreamControlsBarProps {
  channel: StreamChannel;
  active: boolean;
  quality?: StreamQuality;
  fps?: number;
  onStart: () => void;
  onStop: () => void;
  onClear: () => void;
  onQualityChange?: (quality: StreamQuality) => void;
  onFpsChange?: (fps: number) => void;
}

export function StreamControlsBar({
  channel,
  active,
  quality = 'medium',
  fps = 10,
  onStart,
  onStop,
  onClear,
  onQualityChange,
  onFpsChange,
}: StreamControlsBarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] font-mono text-xs">
      <div className="flex items-center gap-2">
        {!active ? (
          <button
            type="button"
            onClick={onStart}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#22C55E] hover:bg-[#22C55E]/90 text-[#0B0F17] font-bold text-[11px]"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Start {channel.toUpperCase()}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onStop}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#F43F5E] hover:bg-[#F43F5E]/90 text-white font-bold text-[11px]"
          >
            <Square className="w-3.5 h-3.5" />
            <span>Stop</span>
          </button>
        )}

        <button
          type="button"
          onClick={onClear}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#131B2A] hover:bg-[#1A253A] border border-[#1E293B] text-[11px] text-[#94A3B8] hover:text-[#F1F5F9]"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Clear</span>
        </button>
      </div>

      <div className="flex items-center gap-2 text-[11px]">
        {onQualityChange && (
          <select
            value={quality}
            onChange={(e) => onQualityChange(e.target.value as StreamQuality)}
            aria-label="Stream quality"
            className="px-2 py-1 rounded bg-[#131B2A] border border-[#1E293B] text-[#F1F5F9]"
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        )}

        {onFpsChange && (
          <select
            value={fps}
            onChange={(e) => onFpsChange(Number(e.target.value) || 10)}
            aria-label="Target FPS"
            className="px-2 py-1 rounded bg-[#131B2A] border border-[#1E293B] text-[#F1F5F9]"
          >
            <option value={5}>5 FPS</option>
            <option value={10}>10 FPS</option>
            <option value={15}>15 FPS</option>
            <option value={24}>24 FPS</option>
          </select>
        )}
      </div>
    </div>
  );
}
