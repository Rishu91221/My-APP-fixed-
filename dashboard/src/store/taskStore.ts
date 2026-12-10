import { create } from 'zustand';
import type { TaskFilterState, TaskRecord, TaskState } from '@/types/task';

export interface TaskStoreState {
  tasks: TaskRecord[];
  selectedTaskId: string | null;
  filters: TaskFilterState;
  setTasks: (tasks: TaskRecord[]) => void;
  removeTask: (taskId: string) => void;
  upsertTask: (task: TaskRecord) => void;
  updateTaskState: (taskId: string, state: TaskState, extra?: Partial<TaskRecord>) => void;
  setSelectedTaskId: (taskId: string | null) => void;
  setFilters: (patch: Partial<TaskFilterState>) => void;
  resetFilters: () => void;
}

const DEFAULT_FILTERS: TaskFilterState = {
  state: 'ALL',
  deviceId: 'ALL',
  capability: 'ALL',
  search: '',
};

export const useTaskStore = create<TaskStoreState>((set) => ({
  tasks: [],
  selectedTaskId: null,
  filters: { ...DEFAULT_FILTERS },

  setTasks: (tasks) => set({ tasks }),
  removeTask: (taskId) =>
    set((s) => ({ tasks: s.tasks.filter((t) => t.id !== taskId) })),

  upsertTask: (task) =>
    set((s) => {
      const idx = s.tasks.findIndex((t) => t.id === task.id);
      if (idx === -1) {
        return { tasks: [task, ...s.tasks] };
      }
      const next = [...s.tasks];
      next[idx] = { ...next[idx], ...task };
      return { tasks: next };
    }),

  updateTaskState: (taskId, nextState, extra) =>
    set((s) => ({
      tasks: s.tasks.map((t) =>
        t.id === taskId ? { ...t, state: nextState, ...(extra ?? {}) } : t
      ),
    })),

  setSelectedTaskId: (selectedTaskId) => set({ selectedTaskId }),

  setFilters: (patch) =>
    set((s) => ({
      filters: { ...s.filters, ...patch },
    })),

  resetFilters: () => set({ filters: { ...DEFAULT_FILTERS } }),
}));
