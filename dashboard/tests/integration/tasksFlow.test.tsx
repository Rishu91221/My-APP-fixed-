import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TaskCreateForm } from '@/components/tasks/TaskCreateForm';
import { taskApi } from '@/services/taskApi';
import { deviceApi } from '@/services/deviceApi';
import { useTaskStore } from '@/store/taskStore';

function renderWithQuery(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe('TasksFlow integration', () => {
  it('dispatches a task through taskApi and records it in taskStore', async () => {
    useTaskStore.getState().setTasks([]);
    vi.spyOn(deviceApi, 'list').mockResolvedValue([
      { id: 'dev-alpha', label: 'alpha-node', platform: 'android', status: 'online' },
    ]);
    const createSpy = vi.spyOn(taskApi, 'create').mockResolvedValue({
      id: 'task-created-1',
      device_id: 'dev-alpha',
      capability: 'device_info',
      state: 'queued',
      priority: 5,
      created_at: '2026-12-06T01:00:00Z',
    });

    const onCreated = vi.fn();
    renderWithQuery(<TaskCreateForm defaultDeviceId="dev-alpha" onCreated={onCreated} />);

    const submitBtn = screen.getByRole('button', { name: /dispatch task/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          device_id: 'dev-alpha',
          capability: 'device_info',
        })
      );
      expect(useTaskStore.getState().tasks).toHaveLength(1);
      expect(onCreated).toHaveBeenCalledTimes(1);
    });
  });
});
