import { formatRelativeTime } from '@/lib/formatters';
import type { AuditEntry } from '@/types/audit';

export interface AuditLogTableProps {
  entries: AuditEntry[];
  loading?: boolean;
  onSelectMerkleProof?: (seq: number) => void;
}

export function AuditLogTable({
  entries,
  loading = false,
  onSelectMerkleProof,
}: AuditLogTableProps) {
  return (
    <div className="rounded-xl bg-[#131B2A] border border-[#1E293B] overflow-x-auto font-mono text-xs">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-[#1E293B] bg-[#0B0F17]/70 text-[10px] uppercase text-[#94A3B8]">
            <th className="py-3 px-4">Seq</th>
            <th className="py-3 px-4">Action</th>
            <th className="py-3 px-4">Actor</th>
            <th className="py-3 px-4">Entry Hash</th>
            <th className="py-3 px-4">Time</th>
            {onSelectMerkleProof && <th className="py-3 px-4 text-right">Merkle</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#1E293B]">
          {loading && (
            <tr>
              <td colSpan={onSelectMerkleProof ? 6 : 5} className="py-10 text-center text-[#94A3B8]">
                Loading audit chain...
              </td>
            </tr>
          )}
          {!loading && entries.length === 0 && (
            <tr>
              <td colSpan={onSelectMerkleProof ? 6 : 5} className="py-10 text-center text-[#64748B]">
                No audit log entries recorded.
              </td>
            </tr>
          )}
          {entries.map((entry) => (
            <tr key={entry.seq} className="hover:bg-[#1A253A]/60">
              <td className="py-3 px-4 font-bold text-[#38BDF8]">#{entry.seq}</td>
              <td className="py-3 px-4 font-semibold text-[#F1F5F9]">{entry.action}</td>
              <td className="py-3 px-4 text-[#94A3B8]">{entry.actor}</td>
              <td className="py-3 px-4 text-[11px] text-[#94A3B8]">
                {(entry.entry_hash || '').slice(0, 18)}...
              </td>
              <td className="py-3 px-4 text-[#94A3B8]">
                {entry.timestamp ? formatRelativeTime(entry.timestamp) : '—'}
              </td>
              {onSelectMerkleProof && (
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => onSelectMerkleProof(entry.seq)}
                    className="px-2.5 py-1 rounded bg-[#0B0F17] hover:bg-[#1E293B] border border-[#1E293B] text-[11px] text-[#38BDF8]"
                  >
                    Proof
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
