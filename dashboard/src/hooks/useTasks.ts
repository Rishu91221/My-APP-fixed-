import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { taskApi, type TaskListParams } from '@/services/taskApi';
import { useTaskStore } from '@/store/taskStore';
import { useToast } from './useToast';
import { parseApiError } from '@/lib/errors';
import type { CreateTaskRequest } from '@/types/task';

export const TASKS_QUERY_KEY = ['tasks'] as const;

export function useTasks(params?: TaskListParams) {
  const setTasks = useTaskStore((s) => s.setTasks);
  const query = useQuery({
    queryKey: [...TASKS_QUERY_KEY, params ?? {}],
    queryFn: () => taskApi.list(params),
    refetchInterval: 8_000,
  });

  useEffect(() => {
    if (query.data) {
      setTasks(query.data);
    }
  }, [query.data, setTasks]);

  return query;
}

export function useTask(taskId: string) {
  return useQuery({
    queryKey: [...TASKS_QUERY_KEY, taskId],
    queryFn: () => taskApi.getById(taskId),
    enabled: Boolean(taskId),
    refetchInterval: 5_000,
  });
}

export function useCreateTask() {
  const qc = useQueryClient();
  const upsertTask = useTaskStore((s) => s.upsertTask);
  const { pushToast } = useToast();

  return useMutation({
    mutationFn: (payload: CreateTaskRequest) => taskApi.create(payload),
    onSuccess: (task) => {
      upsertTask(task);
      void qc.invalidateQueries({ queryKey: TASKS_QUERY_KEY });
      pushToast('success', `Task queued: ${task.capability}`);
    },
    onError: (err) => {
      pushToast('error', parseApiError(err));
    },
  });
}

export function useCancelTask() {
  const qc = useQueryClient();
  const { pushToast } = useToast();

  return useMutation({
    mutationFn: (taskId: string) => taskApi.cancel(taskId),
    onSuccess: (_data, taskId) => {
      void qc.invalidateQueries({ queryKey: TASKS_QUERY_KEY });
      pushToast('info', `Task ${taskId.slice(0, 8)} cancelled`);
    },
    onError: (err) => {
      pushToast('error', parseApiError(err));
    },
  });
}
