import { apiClient } from './apiClient';
import type { LootArtifact, LootDecryptResponse } from '@/types/audit';

export interface LootListParams {
  device_id?: string;
  kind?: string;
  limit?: number;
}

export const lootApi = {
  list: async (params?: LootListParams): Promise<LootArtifact[]> => {
    const cleaned: Record<string, string | number> = {};
    if (params?.device_id) cleaned.device_id = params.device_id;
    if (params?.kind && params.kind !== 'ALL') cleaned.kind = params.kind;
    if (typeof params?.limit === 'number') cleaned.limit = params.limit;

    const res = await apiClient.get<
      | { loot?: LootArtifact[]; artifacts?: LootArtifact[]; items?: LootArtifact[] }
      | LootArtifact[]
    >('/loot', { params: cleaned });

    const raw = Array.isArray(res.data)
      ? res.data
      : (res.data?.loot ?? res.data?.artifacts ?? res.data?.items ?? []);

    // Backend uses sha256_hex; dashboard types use sha256.
    return raw.map((item) => {
      const anyItem = item as LootArtifact & { sha256_hex?: string };
      return {
        ...anyItem,
        sha256: anyItem.sha256 ?? anyItem.sha256_hex,
        size_bytes: Number(anyItem.size_bytes) || 0,
      };
    });
  },

  getById: async (id: string): Promise<LootArtifact> => {
    const res = await apiClient.get<
      { artifact?: LootArtifact & { sha256_hex?: string } } & LootArtifact & {
        sha256_hex?: string;
      }
    >(`/loot/${encodeURIComponent(id)}`);
    const raw = res.data?.artifact ?? res.data;
    return {
      ...raw,
      id: String(raw.id),
      device_id: String(raw.device_id),
      kind: raw.kind,
      size_bytes: Number(raw.size_bytes) || 0,
      sha256: raw.sha256 ?? (raw as { sha256_hex?: string }).sha256_hex,
    };
  },

  decrypt: async (id: string): Promise<LootDecryptResponse> => {
    const res = await apiClient.post<LootDecryptResponse>(
      `/loot/${encodeURIComponent(id)}/decrypt`
    );
    return res.data;
  },

  keep: async (id: string): Promise<void> => {
    await apiClient.post(`/loot/${encodeURIComponent(id)}/keep`);
  },

  discard: async (id: string): Promise<void> => {
    await apiClient.post(`/loot/${encodeURIComponent(id)}/discard`);
  },

  download: async (id: string): Promise<Blob> => {
    const res = await apiClient.get<Blob>(`/loot/${encodeURIComponent(id)}/download`, {
      responseType: 'blob',
    });

    if (!res.data || res.data.size === 0) {
      throw new Error('Download failed: empty response body');
    }

    const rawLen = res.headers?.['content-length'];
    if (rawLen !== undefined && rawLen !== '') {
      const expectedSize = Number(rawLen);
      if (Number.isFinite(expectedSize) && expectedSize > 0 && res.data.size !== expectedSize) {
        throw new Error(
          `Download incomplete: received ${res.data.size} of ${expectedSize} bytes`
        );
      }
    }

    const expectedSha = String(res.headers?.['x-loot-sha256'] ?? '').toLowerCase();
    if (/^[0-9a-f]{64}$/.test(expectedSha) && globalThis.crypto?.subtle) {
      const digest = new Uint8Array(
        await crypto.subtle.digest('SHA-256', await res.data.arrayBuffer())
      );
      const actual = Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
      if (actual !== expectedSha) {
        throw new Error('Download failed integrity check: hash mismatch');
      }
    }

    return res.data;
  },
};
