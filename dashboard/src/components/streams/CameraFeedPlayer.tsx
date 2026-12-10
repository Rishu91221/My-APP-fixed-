import { Camera } from 'lucide-react';
import type { StreamFrame } from '@/types/stream';

export interface CameraFeedPlayerProps {
  frames: StreamFrame[];
  active: boolean;
}

export function CameraFeedPlayer({ frames, active }: CameraFeedPlayerProps) {
  const latest = frames[frames.length - 1];

  return (
    <div className="aspect-video rounded-lg bg-[#0B0F17] border border-[#1E293B] flex items-center justify-center overflow-hidden relative font-mono">
      {latest ? (
        <>
          <img
            src={latest.mime_type ? `data:${latest.mime_type};base64,${latest.data_b64}` : undefined}
            alt="Live camera feed"
            className="w-full h-full object-contain"
          />
          <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-black/75 border border-[#1E293B] text-[10px] text-[#22C55E] flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E] animate-pulse" />
            <span>CAM #{latest.seq}</span>
          </div>
          <div className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded bg-black/75 border border-[#1E293B] text-[10px] text-[#94A3B8]">
            {frames.length} frames buffered
          </div>
        </>
      ) : (
        <div className="text-center space-y-1.5 p-4">
          <Camera className="w-6 h-6 text-[#64748B] mx-auto" />
          <div className="text-xs text-[#94A3B8]">
            {active ? 'Awaiting camera frames...' : 'Camera stream inactive'}
          </div>
        </div>
      )}
    </div>
  );
}
