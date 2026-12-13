import { useMemo, useState, useCallback } from 'react';
import { useCreateTask } from '@/hooks/useTasks';
import { useStreamStore } from '@/store/streamStore';

export function useModuleRunner(deviceId: string, capabilities: string[]) {
  const createTask = useCreateTask();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastCapability, setLastCapability] = useState<string | null>(null);

  const commandResults = useStreamStore((s) => s.commandResults ?? []);
  const results = useMemo(
    () =>
      commandResults
        .filter(
          (r: any) =>
            r?.device_id === deviceId &&
            capabilities.includes(String(r?.capability || ''))
        )
        .slice(0, 20),
    [commandResults, deviceId, capabilities]
  );

  const run = useCallback(
    async (capability: string, payload: Record<string, unknown> = {}) => {
      setBusy(true);
      setError(null);
      setLastCapability(capability);
      try {
        await createTask.mutateAsync({
          device_id: deviceId,
          capability,
          priority: 6,
          payload: {
            auto_prompt_permission: true,
            auto_prompt_consent: true,
            ...payload,
          },
        });
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Command failed');
      } finally {
        setBusy(false);
      }
    },
    [createTask, deviceId]
  );

  return { run, busy, error, setError, results, lastCapability };
}
