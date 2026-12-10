import { apiClient } from './apiClient';
import type {
  DeadmanRecoverRequest,
  DeadmanRecoverResponse,
  DeadmanStatus,
} from '@/types/audit';

export interface ArmDeadmanRequest {
  threshold?: number;
  total_shares?: number;
  timeout_seconds?: number;
}

export const deadmanApi = {
  getStatus: async (): Promise<DeadmanStatus> => {
    const res = await apiClient.get<{ status?: DeadmanStatus } & DeadmanStatus>('/deadman/status');
    const raw = res.data?.status ?? res.data;
    return {
      armed: Boolean(raw?.armed),
      threshold: typeof raw?.threshold === 'number' ? raw.threshold : 3,
      total_shares: typeof raw?.total_shares === 'number' ? raw.total_shares : 5,
      last_heartbeat_at: raw?.last_heartbeat_at,
      next_heartbeat_due_at: raw?.next_heartbeat_due_at,
      timeout_seconds: raw?.timeout_seconds,
      share_holders: raw?.share_holders ?? [],
    };
  },

  // One-time export for distribution to holders. Callers must download it and never render it.
  exportShares: async (): Promise<string[]> => {
    const res = await apiClient.post<{ shares: string[] }>('/deadman/shares/export', {});
    return res.data.shares;
  },

  // The arm response carries only the share count. Shares are never part of it.
  arm: async (payload?: ArmDeadmanRequest): Promise<DeadmanStatus & { share_count?: number }> => {
    // Backend requires threshold + total_shares (i32); defaults match the status UI.
    const body = {
      threshold: payload?.threshold ?? 3,
      total_shares: payload?.total_shares ?? 5,
    };
    const res = await apiClient.post<{ status?: DeadmanStatus; share_count?: number } & DeadmanStatus>(
      '/deadman/arm',
      body
    );
    const raw = res.data?.status ?? res.data;
    return {
      share_count: res.data?.share_count,
      armed: true,
      threshold: raw?.threshold ?? 3,
      total_shares: raw?.total_shares ?? 5,
      last_heartbeat_at: raw?.last_heartbeat_at,
      next_heartbeat_due_at: raw?.next_heartbeat_due_at,
      timeout_seconds: raw?.timeout_seconds,
      share_holders: raw?.share_holders ?? [],
    };
  },

  disarm: async (shares: string[]): Promise<DeadmanStatus> => {
    const res = await apiClient.post<{ ok?: boolean }>('/deadman/disarm', { shares });
    if (res.data?.ok !== true) {
      throw new Error('Disarm was rejected: the shares did not match.');
    }
    return {
      armed: false,
      threshold: 3,
      total_shares: 5,
      share_holders: [],
    };
  },

  heartbeat: async (): Promise<{ ok: boolean; last_heartbeat_at?: string }> => {
    const res = await apiClient.post<{ ok?: boolean; last_heartbeat_at?: string }>(
      '/deadman/heartbeat'
    );
    return {
      ok: res.data?.ok ?? true,
      last_heartbeat_at: res.data?.last_heartbeat_at,
    };
  },

  recover: async (payload: DeadmanRecoverRequest): Promise<DeadmanRecoverResponse> => {
    const res = await apiClient.post<DeadmanRecoverResponse>('/deadman/recover', payload);
    return res.data;
  },
};
