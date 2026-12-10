import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clientAudit } from '@/lib/clientAudit';
import { deviceApi, type DeviceListParams } from '@/services/deviceApi';
import { useDeviceStore } from '@/store/deviceStore';
import { useToast } from './useToast';
import { parseApiError } from '@/lib/errors';
import type { EnrollRequest, RevokeDeviceRequest } from '@/types/device';

export const DEVICES_QUERY_KEY = ['devices'] as const;

function getHttpStatus(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const anyErr = err as {
    status?: number;
    response?: { status?: number };
    cause?: { status?: number };
  };
  return anyErr.response?.status ?? anyErr.status ?? anyErr.cause?.status;
}

function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  const status = getHttpStatus(error);
  if (status === 400 || status === 401 || status === 403 || status === 404) {
    return false;
  }
  return failureCount < 2;
}

export function useDevices(params?: DeviceListParams) {
  const setDevices = useDeviceStore((s) => s.setDevices);
  const query = useQuery({
    queryKey: [...DEVICES_QUERY_KEY, params ?? {}],
    queryFn: () => deviceApi.list(params),
    refetchInterval: (q) => (q.state.error ? false : 15_000),
    retry: shouldRetryQuery,
  });

  useEffect(() => {
    if (query.data) {
      setDevices(query.data);
    }
  }, [query.data, setDevices]);

  return query;
}

export function useDevice(id: string) {
  const upsertDevice = useDeviceStore((s) => s.upsertDevice);
  const query = useQuery({
    queryKey: [...DEVICES_QUERY_KEY, id],
    queryFn: () => deviceApi.getById(id),
    enabled: Boolean(id.trim()),
    // Pause automatic polling once a query errors (such as 404) so the console isn't spammed
    refetchInterval: (q) => (q.state.error ? false : 10_000),
    retry: shouldRetryQuery,
  });

  useEffect(() => {
    if (query.data) {
      upsertDevice(query.data);
    }
  }, [query.data, upsertDevice]);

  return query;
}

export function useEnrollDevice() {
  const qc = useQueryClient();
  const { pushToast } = useToast();

  return useMutation({
    mutationFn: (payload: EnrollRequest) => deviceApi.enroll(payload),
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: DEVICES_QUERY_KEY });
      pushToast('success', `Endpoint enrolled: ${data.label || data.device_id || data.id || 'OK'}`);
    },
    onError: (err) => {
      pushToast('error', parseApiError(err));
    },
  });
}

export function useRevokeDevice() {
  const qc = useQueryClient();
  const { pushToast } = useToast();

  return useMutation({
    mutationFn: ({ id, reason, wipe_on_revoke, mfa_code }: { id: string; reason?: string } & RevokeDeviceRequest) =>
      deviceApi.revoke(id, { reason, wipe_on_revoke, mfa_code }),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: DEVICES_QUERY_KEY });
      pushToast(
        'warning',
        vars.wipe_on_revoke
          ? `Endpoint ${vars.id} wipe queued; revoke follows acknowledgement`
          : `Endpoint ${vars.id} revoked`,
      );
    },
    onError: (err) => {
      pushToast('error', parseApiError(err));
    },
  });
}

export function usePingDevice() {
  const { pushToast } = useToast();

  return useMutation({
    mutationFn: (id: string) => deviceApi.ping(id),
    onSuccess: (_data, id) => {
      pushToast('info', `Ping dispatched to ${id}`);
    },
    onError: (err) => {
      pushToast('error', parseApiError(err));
    },
  });
}

export function useEraseDevice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      deviceApi.erase(id, { reason }),
    onSuccess: (_data, vars) => {
      clientAudit('device.erase', vars.id);
      void qc.invalidateQueries({ queryKey: ['devices'] });
      void qc.invalidateQueries({ queryKey: ['device', vars.id] });
    },
  });
}
