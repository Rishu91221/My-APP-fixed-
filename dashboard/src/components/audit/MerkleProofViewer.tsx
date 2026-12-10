import { useState } from 'react';
import { Check, Copy, X, ShieldCheck, AlertTriangle } from 'lucide-react';
import type { MerkleProofData } from '@/types/audit';
import { auditApi } from '@/services/auditApi';

export interface MerkleProofViewerProps {
  proof: MerkleProofData | null;
  onClose: () => void;
}

type VerifyState = 'idle' | 'checking' | 'verified' | 'invalid' | 'error';

export function MerkleProofViewer({ proof, onClose }: MerkleProofViewerProps) {
  const [copied, setCopied] = useState(false);
  const [verifyState, setVerifyState] = useState<VerifyState>('idle');
  const [verifyDetail, setVerifyDetail] = useState<string | null>(null);

  if (!proof) return null;

  const serialized = JSON.stringify(proof, null, 2);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(serialized);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleVerify = async () => {
    setVerifyState('checking');
    setVerifyDetail(null);
    try {
      // Server-side independent verification of the chain / entry
      const report = await auditApi.verifyChain();
      if (report.valid) {
        setVerifyState('verified');
        setVerifyDetail(
          `Chain valid · ${report.checked_entries} entries` +
            (report.merkle_root ? ` · root ${String(report.merkle_root).slice(0, 16)}…` : '')
        );
      } else {
        setVerifyState('invalid');
        setVerifyDetail(
          report.broken_at_seq != null
            ? `Broken at seq ${report.broken_at_seq}`
            : 'Chain verification failed'
        );
      }
    } catch (e) {
      setVerifyState('error');
      setVerifyDetail(e instanceof Error ? e.message : 'Verification request failed');
    }
  };

  const statusBadge = () => {
    switch (verifyState) {
      case 'verified':
        return (
          <span className="inline-flex items-center gap-1 text-[#34D399] text-[11px]">
            <ShieldCheck className="w-3.5 h-3.5" /> Verified by server
          </span>
        );
      case 'invalid':
        return (
          <span className="inline-flex items-center gap-1 text-[#F43F5E] text-[11px]">
            <AlertTriangle className="w-3.5 h-3.5" /> Invalid
          </span>
        );
      case 'checking':
        return <span className="text-[11px] text-[#FBBF24]">Checking…</span>;
      case 'error':
        return <span className="text-[11px] text-[#F43F5E]">Verify error</span>;
      default:
        return (
          <span className="text-[11px] text-[#94A3B8]">
            Retrieved only — not yet verified
          </span>
        );
    }
  };

  return (
    <div className="p-4 rounded-xl bg-[#131B2A] border border-[#38BDF8]/40 space-y-2.5 font-mono text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-[#38BDF8]">
          MERKLE PROOF — ENTRY #{(proof as { seq?: number }).seq ?? '?'}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleVerify()}
            disabled={verifyState === 'checking'}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0B0F17] border border-[#1E293B] text-[10px] text-[#38BDF8] hover:text-[#F1F5F9]"
          >
            <ShieldCheck className="w-3 h-3" />
            <span>Verify</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0B0F17] border border-[#1E293B] text-[10px] text-[#94A3B8] hover:text-[#F1F5F9]"
          >
            {copied ? <Check className="w-3 h-3 text-[#22C55E]" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copied' : 'Copy JSON'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0B0F17] border border-[#1E293B] text-[10px] text-[#94A3B8]"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2">{statusBadge()}</div>
      {verifyDetail && <p className="text-[10px] text-[#94A3B8]">{verifyDetail}</p>}

      <pre className="text-[10px] text-[#94A3B8] overflow-auto max-h-64 p-2 rounded bg-[#0B0F17] border border-[#1E293B]">
        {serialized}
      </pre>
    </div>
  );
}
