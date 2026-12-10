export interface ApiErrorPayload {
  detail?: string;
  message?: string;
  error?: string;
  code?: string;
  status_code?: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page?: number;
  page_size?: number;
}

export interface HealthStatusResponse {
  status: 'ok' | 'degraded' | 'down' | string;
  version?: string;
  uptime_seconds?: number;
  timestamp?: string;
}

export interface TelemetryEventMessage {
  id?: string;
  event_type: string;
  device_id?: string;
  task_id?: string;
  timestamp: string;
  summary?: string;
  payload?: Record<string, unknown>;
}
