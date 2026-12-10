import { Server } from 'lucide-react';
import type { DeviceRecord } from '@/types/device';

export interface DeviceInfoCardProps {
  device: DeviceRecord;
}

export function DeviceInfoCard({ device }: DeviceInfoCardProps) {
  const rows: Array<{ label: string; value: string }> = [
    { label: 'Endpoint ID', value: device.id },
    { label: 'Label', value: device.label || '—' },
    { label: 'Platform', value: (device.platform || 'unknown').toUpperCase() },
    { label: 'OS / Kernel', value: device.os_version || device.kernel || '—' },
    { label: 'Architecture', value: device.arch || '—' },
    { label: 'Agent Version', value: device.agent_version || '—' },
    { label: 'Hostname', value: device.hostname || '—' },
    { label: 'IP Address', value: device.ip_address || '—' },
  ];

  return (
    <div className="p-4 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-3 font-mono text-xs">
      <div className="flex items-center gap-2">
        <Server className="w-4 h-4 text-[#38BDF8]" />
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#F1F5F9]">
          Endpoint System Profile
        </h3>
      </div>

      <dl className="divide-y divide-[#1E293B] rounded-lg bg-[#0B0F17] border border-[#1E293B] px-3">
        {rows.map((r) => (
          <div key={r.label} className="py-2 flex items-center justify-between gap-4">
            <dt className="text-[11px] text-[#64748B] shrink-0">{r.label}</dt>
            <dd className="text-[11px] text-[#F1F5F9] truncate text-right">{r.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
