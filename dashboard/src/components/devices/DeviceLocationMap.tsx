import { useState } from 'react';
import { Check, Copy, MapPin, Navigation } from 'lucide-react';
import type { DeviceRecord } from '@/types/device';

export interface DeviceLocationMapProps {
  device: DeviceRecord;
}

export function DeviceLocationMap({ device }: DeviceLocationMapProps) {
  const [copied, setCopied] = useState(false);

  const lat =
    typeof device.location?.lat === 'number'
      ? device.location.lat
      : typeof device.latitude === 'number'
        ? device.latitude
        : null;

  const lng =
    typeof device.location?.lng === 'number'
      ? device.location.lng
      : typeof device.longitude === 'number'
        ? device.longitude
        : null;

  const accuracy =
    typeof device.location?.accuracy_m === 'number'
      ? `±${Math.round(device.location.accuracy_m)}m`
      : null;

  const hasCoords = lat !== null && lng !== null;
  const coordString = hasCoords ? `${lat.toFixed(6)}, ${lng.toFixed(6)}` : 'Unavailable';

  const handleCopy = async () => {
    if (!hasCoords) return;
    try {
      await navigator.clipboard.writeText(coordString);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="p-4 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-3 font-mono text-xs">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MapPin className="w-4 h-4 text-[#38BDF8]" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#F1F5F9]">
            Geolocation Telemetry
          </h3>
        </div>
        {hasCoords && (
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0B0F17] hover:bg-[#1A253A] border border-[#1E293B] text-[10px] text-[#94A3B8] hover:text-[#F1F5F9]"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-[#22C55E]" />
                <span className="text-[#22C55E]">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>Copy Coords</span>
              </>
            )}
          </button>
        )}
      </div>

      <div className="p-3.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] flex items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="text-sm font-bold text-[#F1F5F9]">{coordString}</div>
          <div className="text-[10px] text-[#64748B]">
            {hasCoords
              ? `WGS-84 Fix${accuracy ? ` • Accuracy ${accuracy}` : ''}`
              : 'No GPS or fused network fix reported yet'}
          </div>
        </div>
        <Navigation className="w-5 h-5 text-[#38BDF8]/60 shrink-0" />
      </div>
    </div>
  );
}
