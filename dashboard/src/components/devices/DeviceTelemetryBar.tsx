import { BatteryCharging, Clock, Wifi } from 'lucide-react';
import { formatRelativeTime } from '@/lib/formatters';
import type { DeviceRecord } from '@/types/device';

export interface DeviceTelemetryBarProps {
  device: DeviceRecord;
}

export function DeviceTelemetryBar({ device }: DeviceTelemetryBarProps) {
  const batteryPct =
    typeof device.battery_level === 'number'
      ? `${Math.round(device.battery_level)}%`
      : '—';

  const signalLabel =
    typeof device.signal_strength === 'number'
      ? `${device.signal_strength} dBm`
      : device.ip_address || 'LAN/WAN';

  const seenLabel = device.last_seen_at
    ? formatRelativeTime(device.last_seen_at)
    : 'Never';

  return (
    <div className="grid grid-cols-3 gap-2 p-2 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-[10px] font-mono text-[#94A3B8]">
      <div className="flex items-center gap-1.5 min-w-0" title="Battery level">
        <BatteryCharging className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
        <span className="truncate">{batteryPct}</span>
      </div>

      <div className="flex items-center gap-1.5 min-w-0" title="Network / Signal">
        <Wifi className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
        <span className="truncate">{signalLabel}</span>
      </div>

      <div className="flex items-center gap-1.5 min-w-0" title="Last heartbeat">
        <Clock className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
        <span className="truncate">{seenLabel}</span>
      </div>
    </div>
  );
}
