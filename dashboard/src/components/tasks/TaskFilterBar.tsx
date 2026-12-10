import { RotateCcw, Search } from 'lucide-react';
import { useTaskStore } from '@/store/taskStore';
import type { DeviceRecord } from '@/types/device';

export interface TaskFilterBarProps {
  devices: DeviceRecord[];
}

export function TaskFilterBar({ devices }: TaskFilterBarProps) {
  const filters = useTaskStore((s) => s.filters);
  const setFilters = useTaskStore((s) => s.setFilters);
  const resetFilters = useTaskStore((s) => s.resetFilters);

  return (
    <div className="flex flex-wrap items-center gap-3 p-3.5 rounded-xl bg-[#131B2A] border border-[#1E293B] font-mono text-xs">
      <div className="relative flex-1 min-w-[180px]">
        <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={filters.search}
          onChange={(e) => setFilters({ search: e.target.value })}
          placeholder="Search capability or task ID..."
          className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] focus:border-[#38BDF8] focus:outline-none text-[#F1F5F9]"
        />
      </div>

      <select
        value={filters.state}
        onChange={(e) => setFilters({ state: e.target.value as typeof filters.state })}
        className="px-3 py-1.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
      >
        <option value="ALL">All States</option>
        <option value="queued">QUEUED</option>
        <option value="running">RUNNING</option>
        <option value="COMPLETED">COMPLETED</option>
        <option value="FAILED">FAILED</option>
        <option value="CANCELLED">CANCELLED</option>
      </select>

      <select
        value={filters.deviceId}
        onChange={(e) => setFilters({ deviceId: e.target.value })}
        className="px-3 py-1.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
      >
        <option value="ALL">All Endpoints</option>
        {devices.map((d) => (
          <option key={d.id} value={d.id}>
            {d.label || d.id}
          </option>
        ))}
      </select>

      <button
        type="button"
        onClick={resetFilters}
        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B0F17] hover:bg-[#1A253A] border border-[#1E293B] text-[#94A3B8] hover:text-[#F1F5F9]"
      >
        <RotateCcw className="w-3 h-3" />
        <span>Reset</span>
      </button>
    </div>
  );
}
