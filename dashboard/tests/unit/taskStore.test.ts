import { beforeEach, describe, expect, it } from 'vitest';
import { useTaskStore } from '@/store/taskStore';
import type { TaskRecord } from '@/types/task';

const sampleTask: TaskRecord = {
  id: 'task-101',
  device_id: 'dev-1',
  capability: 'sys.info',
  state: 'queued',
  priority: 5,
  created_at: '2026-12-06T00:00:00Z',
};

describe('useTaskStore', () => {
  beforeEach(() => {
    useTaskStore.getState().setTasks([]);
    useTaskStore.getState().resetFilters();
  });

  it('upserts and updates tasks by id', () => {
    useTaskStore.getState().upsertTask(sampleTask);
    expect(useTaskStore.getState().tasks).toHaveLength(1);

    useTaskStore.getState().upsertTask({ ...sampleTask, state: 'completed' });
    expect(useTaskStore.getState().tasks).toHaveLength(1);
    expect(useTaskStore.getState().tasks[0].state).toBe('completed');
  });

  it('removes tasks and resets filter state', () => {
    useTaskStore.getState().upsertTask(sampleTask);
    useTaskStore.getState().setFilters({ state: 'completed', search: 'sys' });
    expect(useTaskStore.getState().filters.state).toBe('completed');

    useTaskStore.getState().resetFilters();
    expect(useTaskStore.getState().filters.state).toBe('ALL');
    expect(useTaskStore.getState().filters.search).toBe('');

    useTaskStore.getState().removeTask('task-101');
    expect(useTaskStore.getState().tasks).toHaveLength(0);
  });
});
