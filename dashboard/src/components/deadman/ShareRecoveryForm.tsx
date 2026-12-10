import React, { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { useRecoverDeadman } from '@/hooks/useDeadmanSwitch';

export function ShareRecoveryForm() {
  const recoverMutation = useRecoverDeadman();
  const [rawShares, setRawShares] = useState('');
  const [output, setOutput] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const shares = rawShares
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (shares.length === 0) return;

    const res = await recoverMutation.mutateAsync({ shares });
    setOutput(res.recovered_secret ?? JSON.stringify(res, null, 2));
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="p-4 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-3 font-mono text-xs"
    >
      <div className="flex items-center gap-2 font-bold text-[#F1F5F9]">
        <KeyRound className="w-4 h-4 text-[#38BDF8]" />
        <span>Recover Shamir Secret</span>
      </div>

      <textarea
        rows={4}
        value={rawShares}
        onChange={(e) => setRawShares(e.target.value)}
        placeholder="Paste threshold shares (one per line)..."
        className="w-full p-2.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] focus:border-[#38BDF8] focus:outline-none text-[#F1F5F9]"
      />

      <button
        type="submit"
        disabled={recoverMutation.isPending || !rawShares.trim()}
        className="w-full py-2 rounded-lg bg-[#38BDF8] hover:bg-[#38BDF8]/90 disabled:opacity-50 text-[#0B0F17] font-bold"
      >
        {recoverMutation.isPending ? 'Recovering...' : 'Recover Secret'}
      </button>

      {output && (
        <pre className="p-2.5 rounded-lg bg-[#0B0F17] border border-[#22C55E]/40 text-[11px] text-[#22C55E] overflow-x-auto whitespace-pre-wrap break-all">
          {output}
        </pre>
      )}
    </form>
  );
}
