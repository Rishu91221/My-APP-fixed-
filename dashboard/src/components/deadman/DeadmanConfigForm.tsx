import { useState } from 'react';
import { HeartPulse, Lock, Unlock } from 'lucide-react';
import { useArmDeadman, useDisarmDeadman, useSendDeadmanHeartbeat } from '@/hooks/useDeadmanSwitch';

export function DeadmanConfigForm() {
  const armMutation = useArmDeadman();
  const disarmMutation = useDisarmDeadman();
  const pulseMutation = useSendDeadmanHeartbeat();
  const [disarmShares, setDisarmShares] = useState('');

  const [threshold, setThreshold] = useState(3);
  const [totalShares, setTotalShares] = useState(5);
  const [timeoutSeconds, setTimeoutSeconds] = useState(3600);

  return (
    <div className="p-4 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-4 font-mono text-xs">
      <div className="grid grid-cols-3 gap-2.5">
        <div>
          <label className="block text-[10px] text-[#94A3B8] mb-1">THRESHOLD</label>
          <input
            type="number"
            min={2}
            max={12}
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value) || 3)}
            className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
          />
        </div>
        <div>
          <label className="block text-[10px] text-[#94A3B8] mb-1">SHARES</label>
          <input
            type="number"
            min={threshold}
            max={16}
            value={totalShares}
            onChange={(e) => setTotalShares(Number(e.target.value) || 5)}
            className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
          />
        </div>
        <div>
          <label className="block text-[10px] text-[#94A3B8] mb-1">TTL (SEC)</label>
          <input
            type="number"
            min={60}
            value={timeoutSeconds}
            onChange={(e) => setTimeoutSeconds(Number(e.target.value) || 3600)}
            className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={armMutation.isPending}
          onClick={() =>
            armMutation.mutate({
              threshold,
              total_shares: totalShares,
              timeout_seconds: timeoutSeconds,
            })
          }
          className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#22C55E] hover:bg-[#22C55E]/90 text-[#0B0F17] font-bold"
        >
          <Lock className="w-3.5 h-3.5" />
          <span>Arm</span>
        </button>

        <textarea
          value={disarmShares}
          onChange={(e) => setDisarmShares(e.target.value)}
          placeholder="Shares, one per line"
          rows={2}
          className="flex-1 px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9] text-xs font-mono"
        />
        <button
          type="button"
          disabled={disarmMutation.isPending || !disarmShares.trim()}
          onClick={() =>
            disarmMutation.mutate(disarmShares.split('\n').map((s) => s.trim()).filter(Boolean))
          }
          className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#0B0F17] hover:bg-[#1E293B] border border-[#1E293B] text-[#F1F5F9]"
        >
          <Unlock className="w-3.5 h-3.5" />
          <span>Disarm</span>
        </button>

        <button
          type="button"
          disabled={pulseMutation.isPending}
          onClick={() => pulseMutation.mutate()}
          className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#38BDF8]/15 hover:bg-[#38BDF8]/25 border border-[#38BDF8]/40 text-[#38BDF8] font-semibold"
        >
          <HeartPulse className="w-3.5 h-3.5" />
          <span>Heartbeat</span>
        </button>
      </div>
    </div>
  );
}
