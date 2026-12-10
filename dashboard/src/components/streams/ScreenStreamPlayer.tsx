import { useState } from 'react';
import { Maximize2, Minimize2, Monitor } from 'lucide-react';
import type { StreamFrame } from '@/types/stream';

export interface ScreenStreamPlayerProps {
  frames: StreamFrame[];
  active: boolean;
}

export function ScreenStreamPlayer({ frames, active }: ScreenStreamPlayerProps) {
  const [fitMode, setFitMode] = useState<'contain' | 'cover'>('contain');
  const latest = frames[frames.length - 1];

  return (
    <div className="aspect-video rounded-lg bg-[#0B0F17] border border-[#1E293B] flex items-center justify-center overflow-hidden relative font-mono">
      {latest ? (
        <>
          <img
            src={`data:${latest.mime_type || 'image/jpeg'};base64,${latest.data_b64}`}
            alt="Live screen stream"
            className={`w-full h-full ${fitMode === 'contain' ? 'object-contain' : 'object-cover'}`}
          />
          <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-black/75 border border-[#1E293B] text-[10px] text-[#38BDF8]">
            SCREEN #{latest.seq}
            {latest.width && latest.height ? ` • ${latest.width}x${latest.height}` : ''}
          </div>
          <button
            type="button"
            onClick={() => setFitMode((m) => (m === 'contain' ? 'cover' : 'contain'))}
            className="absolute top-2.5 right-2.5 p-1.5 rounded bg-black/75 hover:bg-black border border-[#1E293B] text-[#F1F5F9]"
            title="Toggle aspect fit"
          >
            {fitMode === 'contain' ? (
              <Maximize2 className="w-3.5 h-3.5" />
            ) : (
              <Minimize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </>
      ) : (
        <div className="text-center space-y-1.5 p-4">
          <Monitor className="w-6 h-6 text-[#64748B] mx-auto" />
          <div className="text-xs text-[#94A3B8]">
            {active ? 'Awaiting screen capture frames...' : 'Screen stream inactive'}
          </div>
        </div>
      )}
    </div>
  );
}
