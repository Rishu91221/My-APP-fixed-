import { apiClient } from './apiClient';
import type { CreateTaskRequest, TaskRecord } from '@/types/task';

export interface TaskListParams {
  device_id?: string;
  state?: string;
  capability?: string;
  limit?: number;
}

export const taskApi = {
  list: async (params?: TaskListParams): Promise<TaskRecord[]> => {
    const cleaned: Record<string, string | number> = {};
    if (params?.device_id) cleaned.device_id = params.device_id;
    if (params?.state && params.state !== 'ALL') cleaned.state = params.state;
    if (params?.capability && params.capability !== 'ALL') cleaned.capability = params.capability;
    if (typeof params?.limit === 'number') cleaned.limit = params.limit;

    const res = await apiClient.get<{ tasks?: TaskRecord[]; items?: TaskRecord[] } | TaskRecord[]>(
      '/tasks',
      { params: cleaned }
    );
    if (Array.isArray(res.data)) {
      return res.data;
    }
    return res.data?.tasks ?? res.data?.items ?? [];
  },

  getById: async (taskId: string): Promise<TaskRecord> => {
    const res = await apiClient.get<{ task?: TaskRecord } & TaskRecord>(
      `/tasks/${encodeURIComponent(taskId)}`
    );
    return res.data?.task ?? res.data;
  },

  create: async (payload: CreateTaskRequest): Promise<TaskRecord> => {
    const res = await apiClient.post<{ task?: TaskRecord } & TaskRecord>('/tasks', {
      device_id: payload.device_id,
      capability: payload.capability,
      priority: payload.priority ?? 5,
      payload: payload.payload ?? {},
      mfa_code: payload.mfa_code,
    });
    const data = res.data?.task ?? res.data;
    // Backend may return a partial record; merge with the request so the UI stays consistent.
    return {
      id: data.id,
      device_id: data.device_id || payload.device_id,
      capability: data.capability || payload.capability,
      priority: data.priority ?? payload.priority ?? 5,
      state: data.state || 'queued',
      payload: data.payload ?? payload.payload,
      created_at: data.created_at,
      updated_at: data.updated_at,
    };
  },

  cancel: async (taskId: string): Promise<void> => {
    await apiClient.post(`/tasks/${encodeURIComponent(taskId)}/cancel`);
  },
};
