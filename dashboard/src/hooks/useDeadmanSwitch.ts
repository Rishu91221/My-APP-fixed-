import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { deadmanApi, type ArmDeadmanRequest } from '@/services/deadmanApi';
import { useToast } from './useToast';
import { parseApiError } from '@/lib/errors';
import type { DeadmanRecoverRequest } from '@/types/audit';

export const DEADMAN_QUERY_KEY = ['deadman'] as const;

export function useDeadmanStatus() {
  return useQuery({
    queryKey: DEADMAN_QUERY_KEY,
    queryFn: () => deadmanApi.getStatus(),
    refetchInterval: 15_000,
  });
}

export function useArmDeadman() {
  const qc = useQueryClient();
  const { pushToast } = useToast();

  return useMutation({
    mutationFn: (payload?: ArmDeadmanRequest) => deadmanApi.arm(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: DEADMAN_QUERY_KEY });
      pushToast('success', 'Deadman switch armed');
    },
    onError: (err) => {
      pushToast('error', parseApiError(err));
    },
  });
}

export function useDisarmDeadman() {
  const qc = useQueryClient();
  const { pushToast } = useToast();

  return useMutation({
    mutationFn: (shares: string[]) => deadmanApi.disarm(shares),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: DEADMAN_QUERY_KEY });
      pushToast('warning', 'Deadman switch disarmed');
    },
    onError: (err) => {
      pushToast('error', parseApiError(err));
    },
  });
}

/** Downloads the one-time share export as a file. The shares are never stored in state or rendered. */
export function useExportDeadmanShares() {
  const { pushToast } = useToast();

  return useMutation({
    mutationFn: () => deadmanApi.exportShares(),
    onSuccess: (shares) => {
      const blob = new Blob([`${shares.join('\n')}\n`], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'deadman-shares.txt';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      pushToast('warning', 'Shares exported once. Give each to its holder and delete the file.');
    },
    onError: (err) => {
      pushToast('error', parseApiError(err));
    },
  });
}

export function useSendDeadmanHeartbeat() {
  const qc = useQueryClient();
  const { pushToast } = useToast();

  return useMutation({
    mutationFn: () => deadmanApi.heartbeat(),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: DEADMAN_QUERY_KEY });
      pushToast('info', 'Deadman heartbeat pulse transmitted');
    },
    onError: (err) => {
      pushToast('error', parseApiError(err));
    },
  });
}

export function useRecoverDeadman() {
  const { pushToast } = useToast();

  return useMutation({
    mutationFn: (payload: DeadmanRecoverRequest) => deadmanApi.recover(payload),
    onSuccess: () => {
      pushToast('success', 'Shamir secret recovery completed');
    },
    onError: (err) => {
      pushToast('error', parseApiError(err));
    },
  });
}
