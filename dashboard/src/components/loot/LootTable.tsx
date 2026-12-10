import { Download, FileLock2, KeyRound } from 'lucide-react';
import { formatBytes, formatRelativeTime } from '@/lib/formatters';
import type { LootArtifact } from '@/types/audit';

export interface LootTableProps {
  artifacts: LootArtifact[];
  loading?: boolean;
  onDecrypt: (artifact: LootArtifact) => void;
  onDownload: (artifact: LootArtifact) => void;
}

export function LootTable({
  artifacts,
  loading = false,
  onDecrypt,
  onDownload,
}: LootTableProps) {
  return (
    <div className="rounded-xl bg-[#131B2A] border border-[#1E293B] overflow-x-auto font-mono text-xs">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-[#1E293B] bg-[#0B0F17]/70 text-[10px] uppercase text-[#94A3B8]">
            <th className="py-3 px-4">Artifact</th>
            <th className="py-3 px-4">Kind</th>
            <th className="py-3 px-4">Endpoint</th>
            <th className="py-3 px-4">Size</th>
            <th className="py-3 px-4">Timestamp</th>
            <th className="py-3 px-4 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#1E293B]">
          {loading && (
            <tr>
              <td colSpan={6} className="py-10 text-center text-[#94A3B8]">
                Loading vault artifacts...
              </td>
            </tr>
          )}
          {!loading && artifacts.length === 0 && (
            <tr>
              <td colSpan={6} className="py-10 text-center text-[#64748B]">
                No encrypted loot artifacts found.
              </td>
            </tr>
          )}
          {artifacts.map((art) => (
            <tr key={art.id} className="hover:bg-[#1A253A]/60">
              <td className="py-3 px-4">
                <div className="flex items-center gap-2 font-semibold text-[#F1F5F9]">
                  <FileLock2 className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                  <span>{art.filename || art.id}</span>
                </div>
                <div className="text-[10px] text-[#64748B]">{art.id}</div>
              </td>
              <td className="py-3 px-4 uppercase text-[#38BDF8]">{art.kind || 'artifact'}</td>
              <td className="py-3 px-4 text-[#94A3B8]">{art.device_id}</td>
              <td className="py-3 px-4 text-[#94A3B8]">
                {typeof art.size_bytes === 'number' ? formatBytes(art.size_bytes) : '—'}
              </td>
              <td className="py-3 px-4 text-[#94A3B8]">
                {art.created_at ? formatRelativeTime(art.created_at) : '—'}
              </td>
              <td className="py-3 px-4 text-right space-x-2">
                <button
                  type="button"
                  onClick={() => onDecrypt(art)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#22C55E]/10 hover:bg-[#22C55E]/20 border border-[#22C55E]/35 text-[11px] text-[#22C55E]"
                >
                  <KeyRound className="w-3 h-3" />
                  <span>Decrypt</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDownload(art)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0B0F17] hover:bg-[#1E293B] border border-[#1E293B] text-[11px] text-[#F1F5F9]"
                >
                  <Download className="w-3 h-3" />
                  <span>Download</span>
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
