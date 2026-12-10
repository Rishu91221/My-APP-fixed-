import { CheckCircle2, XCircle } from 'lucide-react';
import { formatRelativeTime } from '@/lib/formatters';
import type { CommandResultEntry } from '@/types/stream';

interface CommandResultPanelProps {
  results: CommandResultEntry[];
}

/** Live, newest-first list of command results streamed back from the endpoint. */
export function CommandResultPanel({ results }: CommandResultPanelProps) {
  return (
    <div className="p-5 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-3 text-xs">
      <h2 className="text-xs font-bold uppercase tracking-wider text-[#F1F5F9]">
        Live Command Results ({results.length})
      </h2>
      {results.length === 0 ? (
        <p className="text-[#64748B]">No results yet. Each result appears here when the endpoint finishes a command.</p>
      ) : (
        <ul className="space-y-3 max-h-96 overflow-y-auto">
          {results.map((entry) => (
            <li
              key={`${entry.task_id}-${entry.seq}`}
              className="p-3 rounded-lg bg-[#0B0F17] border border-[#1E293B] space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#F1F5F9]">{entry.capability}</span>
                <span className={`flex items-center gap-1 ${entry.ok ? 'text-[#34D399]' : 'text-[#F87171]'}`}>
                  {entry.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                  {entry.ok ? 'OK' : 'FAILED'}
                </span>
              </div>
              <div className="text-[#64748B] break-all">
                Task {entry.task_id} • {formatRelativeTime(entry.timestamp)}
              </div>
              <pre className="whitespace-pre-wrap break-all text-[#CBD5E1] max-h-48 overflow-auto">
                {JSON.stringify(entry.result ?? entry.error ?? {}, null, 2)}
              </pre>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
