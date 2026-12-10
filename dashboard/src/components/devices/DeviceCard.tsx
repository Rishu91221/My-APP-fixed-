import { Link } from 'react-router-dom';
import { ArrowUpRight, Cpu, ShieldOff } from 'lucide-react';
import { DeviceStatusBadge } from './DeviceStatusBadge';
import { DeviceTelemetryBar } from './DeviceTelemetryBar';
import type { DeviceRecord } from '@/types/device';

export interface DeviceCardProps {
  device: DeviceRecord;
  onRevoke?: (device: DeviceRecord) => void;
  onQuickPing?: (device: DeviceRecord) => void;
}

export function DeviceCard({ device, onRevoke, onQuickPing }: DeviceCardProps) {
  return (
    <div className="p-4 rounded-xl bg-[#131B2A] hover:bg-[#1A253A]/70 border border-[#1E293B] transition-colors space-y-3.5 font-mono">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#38BDF8] shrink-0" />
            <Link
              to={`/devices/${device.id}`}
              className="text-xs font-bold text-[#F1F5F9] hover:text-[#38BDF8] truncate"
            >
              {device.label || device.hostname || device.id}
            </Link>
          </div>
          <div className="text-[10px] text-[#64748B] mt-0.5 truncate">
            {device.id} • {(device.platform || 'unknown').toUpperCase()}
          </div>
        </div>

        <DeviceStatusBadge status={device.status} />
      </div>

      <DeviceTelemetryBar device={device} />

      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#1E293B] text-[11px]">
        <div className="flex items-center gap-2">
          <Link
            to={`/devices/${device.id}`}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0B0F17] hover:bg-[#131B2A] border border-[#1E293B] text-[#38BDF8]"
          >
            <span>Workbench</span>
            <ArrowUpRight className="w-3 h-3" />
          </Link>
          {onQuickPing && (
            <button
              type="button"
              onClick={() => onQuickPing(device)}
              className="px-2.5 py-1 rounded bg-[#0B0F17] hover:bg-[#131B2A] border border-[#1E293B] text-[#94A3B8] hover:text-[#F1F5F9]"
            >
              Ping
            </button>
          )}
        </div>

        {onRevoke && device.status !== 'revoked' && device.status !== 'pending_revoke' && (
          <button
            type="button"
            onClick={() => onRevoke(device)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#F43F5E]/10 hover:bg-[#F43F5E]/20 border border-[#F43F5E]/30 text-[#F43F5E]"
          >
            <ShieldOff className="w-3 h-3" />
            <span>Revoke</span>
          </button>
        )}
      </div>
    </div>
  );
}
