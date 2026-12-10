import { apiClient } from './apiClient';
import type { AuditEntry, ChainVerifyReport, MerkleProofData } from '@/types/audit';

export interface AuditQueryParams {
  limit?: number;
  offset?: number;
  actor?: string;
  action?: string;
  from?: string;
  to?: string;
}

export const auditApi = {
  list: async (params?: AuditQueryParams): Promise<AuditEntry[]> => {
    const res = await apiClient.get<{ entries?: AuditEntry[]; items?: AuditEntry[] } | AuditEntry[]>(
      '/audit',
      { params }
    );
    if (Array.isArray(res.data)) {
      return res.data;
    }
    return res.data?.entries ?? res.data?.items ?? [];
  },

  getBySeq: async (seq: number): Promise<AuditEntry> => {
    const res = await apiClient.get<{ entry?: AuditEntry } & AuditEntry>(`/audit/${seq}`);
    return res.data?.entry ?? res.data;
  },

  verifyChain: async (): Promise<ChainVerifyReport> => {
    const res = await apiClient.get<ChainVerifyReport>('/audit/verify');
    return res.data;
  },

  getMerkleProof: async (seq: number): Promise<MerkleProofData> => {
    const res = await apiClient.get<MerkleProofData>(`/audit/merkle/${seq}`);
    return res.data;
  },

  anchorPublished: async (anchorId: string | number): Promise<Record<string, unknown>> => {
    const res = await apiClient.get<Record<string, unknown>>(
      `/audit/anchors/${encodeURIComponent(String(anchorId))}/published`
    );
    return res.data ?? {};
  },

  exportBundle: async (): Promise<Record<string, unknown>> => {
    const res = await apiClient.get<Record<string, unknown>>('/audit/export');
    return res.data ?? {};
  },
};
