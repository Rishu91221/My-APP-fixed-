import { CheckCircle2, ShieldAlert } from 'lucide-react';
import type { ChainVerifyReport } from '@/types/audit';

export interface ChainVerifyBannerProps {
  report: ChainVerifyReport | null;
}

export function ChainVerifyBanner({ report }: ChainVerifyBannerProps) {
  if (!report) return null;

  const intact = Boolean(report.valid);

  return (
    <div
      className={`p-4 rounded-xl border flex items-start gap-3 font-mono text-xs ${
        intact
          ? 'bg-[#22C55E]/10 border-[#22C55E]/40 text-[#22C55E]'
          : 'bg-[#F43F5E]/10 border-[#F43F5E]/40 text-[#F43F5E]'
      }`}
    >
      {intact ? (
        <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
      ) : (
        <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
      )}
      <div className="space-y-1">
        <div className="font-bold uppercase">
          {intact ? 'AUDIT HASH CHAIN VERIFIED' : 'AUDIT HASH CHAIN INVALID'}
        </div>
        <div className="text-[#F1F5F9]">
          Entries checked: {report.checked_entries ?? 0}
          {typeof report.broken_at_seq === 'number' ? ` • Tamper/break at #${report.broken_at_seq}` : ''}
        </div>
        {report.merkle_root && (
          <div className="text-[11px] text-[#94A3B8] break-all">
            Merkle Root: {report.merkle_root}
          </div>
        )}
      </div>
    </div>
  );
}
