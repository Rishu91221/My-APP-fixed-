import { useState } from 'react';
import { CheckCircle2, FileCheck2, RefreshCw, ShieldAlert } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { useAuditChain, useVerifyAuditChain } from '@/hooks/useAuditChain';
import { auditApi } from '@/services/auditApi';
import { clientAudit } from '@/lib/clientAudit';
import { useToast } from '@/hooks/useToast';
import { formatRelativeTime } from '@/lib/formatters';
import type { ChainVerifyReport, MerkleProofData } from '@/types/audit';

export function AuditPage() {
  const { data: entries = [], isLoading, refetch } = useAuditChain({ limit: 50 });
  const verifyMutation = useVerifyAuditChain();
  const { pushToast } = useToast();

  const [report, setReport] = useState<ChainVerifyReport | null>(null);
  const [proof, setProof] = useState<MerkleProofData | null>(null);
  const [loadingProofSeq, setLoadingProofSeq] = useState<number | null>(null);


  const handleVerify = async () => {
    const res = await verifyMutation.mutateAsync();
    setReport(res);
  };

  const handleExport = async () => {
    try {
      const bundle = await auditApi.exportBundle();
      clientAudit('audit.export', undefined, { count: bundle.entry_count });
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `audit-export-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast('success', 'Audit bundle downloaded');
    } catch {
      pushToast('error', 'Audit export failed');
    }
  };


  const handleInspectMerkle = async (seq: number) => {
    setLoadingProofSeq(seq);
    try {
      const p = await auditApi.getMerkleProof(seq);
      setProof(p);
    } catch {
      pushToast('error', `Failed to load Merkle proof for entry #${seq}`);
    } finally {
      setLoadingProofSeq(null);
    }
  };

  return (
    <div className="space-y-6 font-mono">

      <PageHeader
        title="AUDIT CHAIN & MERKLE PROOFS"
        subtitle="Cryptographic hash-chain continuity and inclusion verification"
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refetch()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#131B2A] hover:bg-[#1A253A] border border-[#1E293B] text-xs text-[#F1F5F9]"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>Reload</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExport()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#38BDF8] text-[#0B0F17] font-bold text-xs"
            >
              <span>Export bundle</span>
            </button>
            <button
              type="button"
              disabled={verifyMutation.isPending}
              onClick={() => void handleVerify()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#22C55E] hover:bg-[#22C55E]/90 text-[#0B0F17] font-bold text-xs"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>{verifyMutation.isPending ? 'Verifying...' : 'Verify Chain'}</span>
            </button>
          </div>
        }
      />

      {report && (
        <div
          className={`p-4 rounded-xl border flex items-start gap-3 text-xs ${
            report.valid
              ? 'bg-[#22C55E]/10 border-[#22C55E]/40 text-[#22C55E]'
              : 'bg-[#F43F5E]/10 border-[#F43F5E]/40 text-[#F43F5E]'
          }`}
        >
          {report.valid ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
          ) : (
            <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <div className="font-bold uppercase">
              {report.valid ? 'HASH CHAIN VERIFIED — INTACT' : 'HASH CHAIN BREAK DETECTED'}
            </div>
            <div className="text-[#F1F5F9]">
              Checked {report.checked_entries ?? entries.length} entries
              {typeof report.broken_at_seq === 'number' ? ` • Break at seq #${report.broken_at_seq}` : ''}
            </div>
            {report.merkle_root && (
              <div className="text-[11px] text-[#94A3B8] break-all">
                Merkle Root: {report.merkle_root}
              </div>
            )}
          </div>
        </div>
      )}

      {proof && (
        <div className="p-4 rounded-xl bg-[#131B2A] border border-[#38BDF8]/40 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-[#38BDF8]">
              MERKLE INCLUSION PROOF — SEQ #{proof.seq}
            </span>
            <button
              type="button"
              onClick={() => setProof(null)}
              className="text-[11px] text-[#94A3B8] hover:text-[#F1F5F9]"
            >
              Close
            </button>
          </div>
          <pre className="p-3 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-[11px] text-[#F1F5F9] overflow-x-auto">
            {JSON.stringify(proof, null, 2)}
          </pre>
        </div>
      )}

      <div className="rounded-xl bg-[#131B2A] border border-[#1E293B] overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#1E293B] bg-[#0B0F17]/70 text-[10px] uppercase text-[#94A3B8]">
              <th className="py-3 px-4">Seq</th>
              <th className="py-3 px-4">Action</th>
              <th className="py-3 px-4">Actor</th>
              <th className="py-3 px-4">Entry Hash</th>
              <th className="py-3 px-4">Timestamp</th>
              <th className="py-3 px-4 text-right">Proof</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E293B]">
            {isLoading && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-[#94A3B8]">
                  Loading immutable audit log...
                </td>
              </tr>
            )}
            {!isLoading && entries.length === 0 && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-[#64748B]">
                  No audit entries available.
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
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    disabled={loadingProofSeq === entry.seq}
                    onClick={() => void handleInspectMerkle(entry.seq)}
                    className="px-2.5 py-1 rounded bg-[#0B0F17] hover:bg-[#1E293B] border border-[#1E293B] text-[11px] text-[#38BDF8]"
                  >
                    {loadingProofSeq === entry.seq ? 'Loading...' : 'Merkle Proof'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
