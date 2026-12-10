export interface DeviceStatusBadgeProps {
  status?: string | null;
}

export function DeviceStatusBadge({ status }: DeviceStatusBadgeProps) {
  const normalized = (status || 'unknown').toLowerCase();

  if (normalized === 'online' || normalized === 'active') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase bg-[#22C55E]/15 text-[#22C55E] border border-[#22C55E]/40">
        <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E] animate-pulse" />
        <span>{normalized}</span>
      </span>
    );
  }

  if (normalized === 'revoked' || normalized === 'quarantined') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase bg-[#F43F5E]/15 text-[#F43F5E] border border-[#F43F5E]/40">
        <span className="w-1.5 h-1.5 rounded-full bg-[#F43F5E]" />
        <span>{normalized}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase bg-[#94A3B8]/10 text-[#94A3B8] border border-[#1E293B]">
      <span className="w-1.5 h-1.5 rounded-full bg-[#64748B]" />
      <span>{normalized}</span>
    </span>
  );
}
