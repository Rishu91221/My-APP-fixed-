import { useMemo, useState } from 'react';
import { Ban, Plus, RefreshCw } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Modal } from '@/components/layout/Modal';
import { useCancelTask, useTasks } from '@/hooks/useTasks';
import { useDevices } from '@/hooks/useDevices';
import { useTaskStore } from '@/store/taskStore';
import { formatRelativeTime } from '@/lib/formatters';
import { TaskCreateForm } from '@/components/tasks/TaskCreateForm';

export function TasksPage() {
  const filters = useTaskStore((s) => s.filters);
  const setFilters = useTaskStore((s) => s.setFilters);

  const { data: tasks = [], isLoading, isError, refetch } = useTasks({
    device_id: filters.deviceId !== 'ALL' ? filters.deviceId : undefined,
    state: filters.state !== 'ALL' ? filters.state : undefined,
  });
  const { data: devices = [] } = useDevices();
  const cancelMutation = useCancelTask();

  const [createOpen, setCreateOpen] = useState(false);
  const [targetDeviceId, setTargetDeviceId] = useState('');

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (filters.search.trim()) {
        const q = filters.search.toLowerCase();
        const hay = `${t.id} ${t.device_id} ${t.capability} ${t.state}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, filters.search]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tasks"
        subtitle="Queue and monitor capability executions"
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refetch()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#131B2A] hover:bg-[#1A253A] border border-[#1E293B] text-xs text-[#F1F5F9]"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!targetDeviceId && devices[0]?.id) {
                  setTargetDeviceId(devices[0].id);
                }
                setCreateOpen(true);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#38BDF8] hover:bg-[#38BDF8]/90 text-[#0B0F17] font-bold text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Task</span>
            </button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-3 p-3.5 rounded-xl bg-[#131B2A] border border-[#1E293B] text-xs">
        <select
          value={filters.state}
          onChange={(e) => setFilters({ state: e.target.value as typeof filters.state })}
          className="px-3 py-1.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
        >
          <option value="ALL">All States</option>
          <option value="queued">QUEUED</option>
          <option value="running">RUNNING</option>
          <option value="completed">COMPLETED</option>
          <option value="failed">FAILED</option>
          <option value="cancelled">CANCELLED</option>
        </select>

        <select
          value={filters.deviceId}
          onChange={(e) => setFilters({ deviceId: e.target.value })}
          className="px-3 py-1.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
        >
          <option value="ALL">All Devices</option>
          {devices.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label || d.id}
            </option>
          ))}
        </select>

        <input
          type="text"
          value={filters.search}
          onChange={(e) => setFilters({ search: e.target.value })}
          placeholder="Filter by capability or ID..."
          className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] focus:border-[#38BDF8] focus:outline-none text-[#F1F5F9]"
        />
      </div>

      <div className="rounded-xl bg-[#131B2A] border border-[#1E293B] overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#1E293B] bg-[#0B0F17]/70 text-[10px] uppercase text-[#94A3B8]">
              <th className="py-3 px-4">Task ID</th>
              <th className="py-3 px-4">Endpoint</th>
              <th className="py-3 px-4">Capability</th>
              <th className="py-3 px-4">State</th>
              <th className="py-3 px-4">Created</th>
              <th className="py-3 px-4 text-right">Control</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E293B]">
            {isLoading && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-[#94A3B8]">
                  Loading task records...
                </td>
              </tr>
            )}
            {isError && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-[#F43F5E]">
                  Failed to load tasks.{' '}
                  <button type="button" onClick={() => void refetch()} className="underline">
                    Retry
                  </button>
                </td>
              </tr>
            )}
            {!isLoading && !isError && filteredTasks.length === 0 && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-[#64748B]">
                  No tasks found.
                </td>
              </tr>
            )}
            {filteredTasks.map((task) => {
              const taskState = task.state;
              const canCancel = taskState === 'queued' || taskState === 'running';
              return (
                <tr key={task.id} className="hover:bg-[#0B0F17]/40">
                  <td className="py-3 px-4 font-mono text-[11px] text-[#94A3B8]">
                    {String(task.id).slice(0, 8)}…
                  </td>
                  <td className="py-3 px-4 text-[#F1F5F9]">
                    {devices.find((d) => d.id === task.device_id)?.label || String(task.device_id).slice(0, 8)}
                  </td>
                  <td className="py-3 px-4 font-mono text-[#38BDF8]">{task.capability}</td>
                  <td className="py-3 px-4">
                    <span
                      className={
                        taskState === 'completed'
                          ? 'text-[#34D399]'
                          : taskState === 'failed'
                            ? 'text-[#F43F5E]'
                            : taskState === 'running'
                              ? 'text-[#FBBF24]'
                              : 'text-[#94A3B8]'
                      }
                    >
                      {taskState}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-[#94A3B8]">
                    {task.created_at ? formatRelativeTime(task.created_at) : '—'}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {canCancel ? (
                      <button
                        type="button"
                        onClick={() => void cancelMutation.mutateAsync(task.id)}
                        className="inline-flex items-center gap-1 text-[11px] text-[#F43F5E]"
                      >
                        <Ban className="w-3 h-3" />
                        <span>Cancel</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-[#64748B]">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Execution Task"
        subtitle="Queue an operational capability on a target device"
      >
        <TaskCreateForm
          defaultDeviceId={targetDeviceId || devices[0]?.id}
          onCreated={() => {
            setCreateOpen(false);
            void refetch();
          }}
        />
      </Modal>
    </div>
  );
}
