import { apiClient } from './apiClient';

/** Thin client for backend enterprise / MDM endpoints already exposed under /api/v1. */

export const enterpriseApi = {
  // --- Approvals ---
  listApprovals: async () => {
    const res = await apiClient.get<{ ok?: boolean; count?: number; requests?: ApprovalRequest[] }>(
      '/approvals'
    );
    return res.data?.requests ?? [];
  },

  requestApproval: async (body: {
    action: string;
    resource: string;
    payload?: Record<string, unknown>;
    required_approvals?: number;
    ttl_minutes?: number;
  }) => {
    const res = await apiClient.post('/approvals', body);
    return res.data;
  },

  decideApproval: async (id: string, approve: boolean, note?: string) => {
    const res = await apiClient.post(`/approvals/${encodeURIComponent(id)}/decide`, {
      approve,
      note,
    });
    return res.data;
  },

  // --- MDM policies ---
  createPolicy: async (body: {
    name: string;
    policy_type: string;
    body: Record<string, unknown>;
  }) => {
    const res = await apiClient.post('/mdm/policies', body);
    return res.data;
  },

  getActivePolicy: async (name: string) => {
    const res = await apiClient.get('/mdm/policies/active', { params: { name } });
    return res.data;
  },

  assignPolicy: async (policyId: string, deviceId: string) => {
    const res = await apiClient.post(`/mdm/policies/${encodeURIComponent(policyId)}/assign`, {
      device_id: deviceId,
    });
    return res.data;
  },

  listIncidents: async () => {
    const res = await apiClient.get('/mdm/incidents');
    return res.data;
  },

  // --- Geofences ---
  listGeofences: async () => {
    const res = await apiClient.get<{ ok?: boolean; geofences?: Geofence[]; items?: Geofence[] }>(
      '/geofences'
    );
    return res.data?.geofences ?? res.data?.items ?? (Array.isArray(res.data) ? res.data : []);
  },

  createGeofence: async (body: {
    name: string;
    lat: number;
    lon: number;
    radius_m: number;
    on_exit_action?: string;
  }) => {
    const res = await apiClient.post('/geofences', body);
    return res.data;
  },

  bindGeofence: async (geofenceId: string, deviceId: string) => {
    const res = await apiClient.post(`/geofences/${encodeURIComponent(geofenceId)}/bind`, {
      device_id: deviceId,
    });
    return res.data;
  },

  evaluateGeofence: async (body: { device_id: string; lat: number; lon: number }) => {
    const res = await apiClient.post('/geofences/evaluate', body);
    return res.data;
  },

  // --- Tenants ---
  listTenants: async () => {
    const res = await apiClient.get('/tenants');
    const data = res.data as { tenants?: Tenant[]; items?: Tenant[]; organizations?: Tenant[] };
    return data?.tenants ?? data?.items ?? data?.organizations ?? (Array.isArray(res.data) ? res.data : []);
  },

  createTenant: async (body: { name: string; slug?: string }) => {
    const res = await apiClient.post('/tenants', body);
    return res.data;
  },

  // --- EMM ---
  emmStatus: async (orgId: string) => {
    const res = await apiClient.get('/emm/status', { params: { org_id: orgId } });
    return res.data;
  },

  emmConfig: async (body: { org_id: string; enterprise_id: string }) => {
    const res = await apiClient.post('/emm/config', body);
    return res.data;
  },

  emmEnrollmentPlan: async (orgId: string) => {
    const res = await apiClient.post('/emm/enrollment-plan', null, {
      params: { org_id: orgId },
    });
    return res.data;
  },

  // --- Zero-touch ---
  zeroTouchStatus: async (orgId: string) => {
    const res = await apiClient.get('/zerotouch/status', { params: { org_id: orgId } });
    return res.data;
  },

  zeroTouchConfig: async (body: { org_id: string; customer_id: string }) => {
    const res = await apiClient.post('/zerotouch/config', body);
    return res.data;
  },
};

export interface ApprovalRequest {
  id: string;
  action: string;
  resource: string;
  requested_by: string;
  status: string;
  required_approvals: number;
  created_at?: string;
  expires_at?: string | null;
  correlation_id?: string | null;
}

export interface Geofence {
  id: string;
  name: string;
  lat: number;
  lon: number;
  radius_m: number;
  active?: boolean;
  on_exit_action?: string;
  created_by?: string;
  created_at?: string;
}

export interface Tenant {
  id: string;
  name?: string;
  slug?: string;
  created_at?: string;
  [key: string]: unknown;
}
