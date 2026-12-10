import type { TaskState } from '@/types/task';

export interface TaskStateBadgeProps {
  state: TaskState | string;
}

export function TaskStateBadge({ state }: TaskStateBadgeProps) {
  const upper = String(state).toUpperCase();

  let cls = 'bg-[#94A3B8]/10 text-[#94A3B8] border-[#1E293B]';
  if (upper === 'COMPLETED' || upper === 'SUCCEEDED') {
    cls = 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/40';
  } else if (upper === 'RUNNING' || upper === 'LEASED') {
    cls = 'bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/40';
  } else if (upper === 'QUEUED') {
    cls = 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/40';
  } else if (upper === 'FAILED' || upper === 'EXPIRED' || upper === 'CANCELLED') {
    cls = 'bg-[#F43F5E]/15 text-[#F43F5E] border-[#F43F5E]/40';
  }

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase border ${cls}`}>
      {upper}
    </span>
  );
}
