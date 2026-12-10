import { Modal } from '@/components/layout/Modal';
import { TaskStateBadge } from './TaskStateBadge';
import type { TaskRecord } from '@/types/task';

export interface TaskResultModalProps {
  task: TaskRecord | null;
  onClose: () => void;
}

export function TaskResultModal({ task, onClose }: TaskResultModalProps) {
  if (!task) return null;

  const bodyContent = task.error
    ? task.error
    : task.result !== undefined
      ? JSON.stringify(task.result, null, 2)
      : 'No output payload recorded yet.';

  return (
    <Modal
      open={Boolean(task)}
      onClose={onClose}
      title={`Task Output — ${task.capability}`}
      subtitle={`ID: ${task.id} • Endpoint: ${task.device_id}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-3 font-mono text-xs">
        <div className="flex items-center justify-between">
          <span className="text-[#94A3B8]">Execution State</span>
          <TaskStateBadge state={task.state} />
        </div>

        <pre
          className={`p-3.5 rounded-lg bg-[#0B0F17] border text-[11px] overflow-x-auto max-h-96 whitespace-pre-wrap break-all ${
            task.error ? 'border-[#F43F5E]/40 text-[#F43F5E]' : 'border-[#1E293B] text-[#F1F5F9]'
          }`}
        >
          {bodyContent}
        </pre>
      </div>
    </Modal>
  );
}
