import { apiClient } from './apiClient';

export type ApkBuildState = 'queued' | 'running' | 'succeeded' | 'failed';

export interface ApkBuildRequest {
  server_url: string;
  app_name?: string;
  application_id?: string;
  cert_sha256?: string;
  version_name?: string;
  version_code?: number;
  build_type?: 'debug' | 'release';
}

export interface ApkBuildJob {
  id: string;
  state: ApkBuildState;
  request: ApkBuildRequest;
  created_at: string;
  started_at?: string | null;
  finished_at?: string | null;
  log_tail: string;
  apk_path?: string | null;
  apk_sha256?: string | null;
  signed?: boolean;
  signer?: string | null;
  error?: string | null;
  created_by: string;
}

export const apkApi = {
  list: async (): Promise<ApkBuildJob[]> => {
    const res = await apiClient.get<{ builds?: ApkBuildJob[] }>('/apk/builds');
    return res.data?.builds ?? [];
  },

  get: async (id: string): Promise<ApkBuildJob> => {
    const res = await apiClient.get<ApkBuildJob>(`/apk/builds/${encodeURIComponent(id)}`);
    return res.data;
  },

  start: async (payload: ApkBuildRequest): Promise<ApkBuildJob> => {
    const res = await apiClient.post<ApkBuildJob>('/apk/builds', payload);
    return res.data;
  },

  /** Returns a blob for the APK (caller should create/revoke object URL). */
  downloadBlob: async (id: string): Promise<Blob> => {
    try {
      const res = await apiClient.get(`/apk/builds/${encodeURIComponent(id)}/download`, {
        responseType: 'blob',
        // APKs can be large; default client timeout is too aggressive.
        timeout: 600_000,
        headers: {
          Accept: 'application/vnd.android.package-archive, application/octet-stream, */*',
        },
      });
      const data = res.data as Blob;
      // Axios may put JSON error bodies into a Blob when responseType is blob.
      if (data && data.type && data.type.includes('application/json')) {
        const text = await data.text();
        throw new Error(text || 'Download failed (JSON error body)');
      }
      if (!data || data.size === 0) {
        throw new Error('Download returned an empty file');
      }
      return data;
    } catch (err: any) {
      // Surface real status/message instead of a generic "Network Error" / CORS blur.
      const status = err?.response?.status;
      const blob = err?.response?.data;
      if (blob instanceof Blob) {
        try {
          const text = await blob.text();
          throw new Error(
            status
              ? `Download failed (${status}): ${text.slice(0, 300)}`
              : `Download failed: ${text.slice(0, 300)}`
          );
        } catch (e) {
          if (e instanceof Error && e.message.startsWith('Download failed')) throw e;
        }
      }
      if (err?.code === 'ERR_NETWORK' || err?.message === 'Network Error') {
        throw new Error(
          'Download network/CORS error. Ensure ALLOWED_ORIGINS includes the dashboard origin and the API is not timing out mid-download.'
        );
      }
      throw err;
    }
  },
};
