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
    const res = await apiClient.get(`/apk/builds/${encodeURIComponent(id)}/download`, {
      responseType: 'blob',
    });
    return res.data as Blob;
  },
};
