import { Ban, Eye, Terminal } from 'lucide-react';
import { TaskStateBadge } from './TaskStateBadge';
import { formatRelativeTime } from '@/lib/formatters';
import type { TaskRecord } from '@/types/task';

export interface TaskCardProps {
  task: TaskRecord;
  onInspect?: (task: TaskRecord) => void;
  onCancel?: (taskId: string) => void;
  cancelling?: boolean;
}

export function TaskCard({ task, onInspect, onCancel, cancelling = false }: TaskCardProps) {
  const state = task.state.toUpperCase();
  const canCancel = state === 'queued' || state === 'running';

  return (
    <div className="p-4 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-3 font-mono text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-[#38BDF8] shrink-0" />
            <span className="font-bold text-[#F1F5F9] truncate">{task.capability}</span>
          </div>
          <div className="text-[10px] text-[#64748B] mt-0.5 truncate">
            Task {task.id} • Device {task.device_id}
          </div>
        </div>
        <TaskStateBadge state={task.state} />
      </div>

      <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
        <span>Priority: {task.priority ?? 5}</span>
        <span>{task.created_at ? formatRelativeTime(task.created_at) : '—'}</span>
      </div>

      <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#1E293B]">
        {onInspect && (
          <button
            type="button"
            onClick={() => onInspect(task)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0B0F17] hover:bg-[#1A253A] border border-[#1E293B] text-[11px] text-[#38BDF8]"
          >
            <Eye className="w-3 h-3" />
            <span>Output</span>
          </button>
        )}
        {canCancel && onCancel && (
          <button
            type="button"
            disabled={cancelling}
            onClick={() => onCancel(task.id)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#F43F5E]/10 hover:bg-[#F43F5E]/20 border border-[#F43F5E]/35 text-[11px] text-[#F43F5E]"
          >
            <Ban className="w-3 h-3" />
            <span>Cancel</span>
          </button>
        )}
      </div>
    </div>
  );
}
