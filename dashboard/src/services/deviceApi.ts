import { apiClient } from './apiClient';
import { API_BASE_URL } from '@/lib/constants';
import type {
  DeviceRecord,
  EnrollRequest,
  EnrollResponse,
  RevokeDeviceRequest,
} from '@/types/device';

export interface DeviceListParams {
  status?: string;
  platform?: string;
  search?: string;
}

// Derive the base server URL by stripping "/api/v1" from the API_BASE_URL.
// If API_BASE_URL is "https://the-weapon.onrender.com/api/v1", 
// SERVER_URL becomes "https://the-weapon.onrender.com".
const SERVER_URL = API_BASE_URL.replace(/\/api\/v1.*$/, '');

export const deviceApi = {
  list: async (
    params?: DeviceListParams
  ): Promise<DeviceRecord[]> => {
    const res = await apiClient.get<{ devices?: DeviceRecord[]; items?: DeviceRecord[] } | DeviceRecord[]>(
      '/devices',
      { params }
    );
    if (Array.isArray(res.data)) {
      return res.data;
    }
    return res.data?.devices ?? res.data?.items ?? [];
  },

  getById: async (id: string): Promise<DeviceRecord> => {
    if (!id.trim()) {
      throw new Error('Device ID is required');
    }
    const res = await apiClient.get<{ device?: DeviceRecord } & DeviceRecord>(`/devices/${encodeURIComponent(id)}`);
    return res.data?.device ?? res.data;
  },

  enroll: async (payload: EnrollRequest): Promise<EnrollResponse> => {
    const body = {
      label: payload.label,
      platform: payload.platform,
      operator_pub_hex: payload.operator_pub_hex,
      // OVERRIDE: Force the QR code to use the Render backend URL, not the Cloudflare frontend URL.
      server_url: SERVER_URL, 
      ...(payload.tags ? { tags: payload.tags } : {}),
      ...(payload.hostname ? { hostname: payload.hostname } : {}),
    };
    const res = await apiClient.post<EnrollResponse>('/devices', body);
    return res.data;
  },

  revoke: async (id: string, payload?: RevokeDeviceRequest | string): Promise<void> => {
    const body: RevokeDeviceRequest =
      typeof payload === 'string' ? { reason: payload } : payload ?? {};
    await apiClient.post(`/devices/${encodeURIComponent(id)}/revoke`, {
      reason: body.reason,
      wipe_on_revoke: Boolean(body.wipe_on_revoke),
      ...(body.mfa_code ? { mfa_code: body.mfa_code } : {}),
    });
  },

  ping: async (id: string): Promise<{ ok: boolean; timestamp?: string }> => {
    const res = await apiClient.post<{ ok?: boolean; timestamp?: string }>(
      `/devices/${encodeURIComponent(id)}/ping`
    );
    return {
      ok: res.data?.ok ?? true,
      timestamp: res.data?.timestamp,
    };
  },

  erase: async (
    id: string,
    payload?: { reason?: string }
  ): Promise<{ ok: boolean }> => {
    const res = await apiClient.post<{ ok?: boolean }>(
      `/devices/${encodeURIComponent(id)}/erase`,
      { reason: payload?.reason ?? 'operator_erasure_request' }
    );
    return { ok: res.data?.ok ?? true };
  },
};
