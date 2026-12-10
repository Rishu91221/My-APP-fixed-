import { ShieldAlert } from 'lucide-react';
import { formatRelativeTime } from '@/lib/formatters';
import type { DeadmanStatus } from '@/types/audit';

export interface DeadmanStatusCardProps {
  status?: DeadmanStatus;
  loading?: boolean;
}

export function DeadmanStatusCard({ status, loading = false }: DeadmanStatusCardProps) {
  const armed = Boolean(status?.armed);

  return (
    <div className="p-4 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-3 font-mono text-xs">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldAlert className={`w-4 h-4 ${armed ? 'text-[#22C55E]' : 'text-[#F59E0B]'}`} />
          <span className="font-bold text-[#F1F5F9]">Deadman Switch State</span>
        </div>
        <span
          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${
            armed
              ? 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/40'
              : 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/40'
          }`}
        >
          {loading ? 'SYNCING' : armed ? 'ARMED' : 'DISARMED'}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5 p-3 rounded-lg bg-[#0B0F17] border border-[#1E293B]">
        <div>
          <div className="text-[10px] text-[#64748B]">THRESHOLD</div>
          <div className="font-bold text-[#38BDF8]">
            {status?.threshold ?? 3} / {status?.total_shares ?? 5}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-[#64748B]">LAST PULSE</div>
          <div className="font-bold text-[#F1F5F9]">
            {status?.last_heartbeat_at ? formatRelativeTime(status.last_heartbeat_at) : '—'}
          </div>
        </div>
      </div>
    </div>
  );
}
