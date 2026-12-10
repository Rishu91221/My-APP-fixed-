import axios, { type AxiosError, type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';
import { API_BASE_URL, AUTH_TOKEN_STORAGE_KEY, RATE_LIMIT_PER_MIN } from '@/lib/constants';
import type { ApiErrorPayload } from '@/types/api';

class ClientRateLimiter {
  private readonly timestamps: number[] = [];
  private readonly maxPerMinute: number;
  private readonly windowMs = 60_000;

  constructor(maxPerMinute: number) {
    this.maxPerMinute = Math.max(10, maxPerMinute);
  }

  acquire(): void {
    const now = Date.now();
    while (this.timestamps.length > 0 && now - this.timestamps[0] >= this.windowMs) {
      this.timestamps.shift();
    }
    if (this.timestamps.length >= this.maxPerMinute) {
      const err: AxiosError<ApiErrorPayload> = new axios.AxiosError(
        `Client request rate limit exceeded (${this.maxPerMinute} req/min)`,
        'ERR_CLIENT_RATE_LIMIT'
      );
      err.status = 429;
      throw err;
    }
    this.timestamps.push(now);
  }
}

const rateLimiter = new ClientRateLimiter(RATE_LIMIT_PER_MIN);

function readSessionToken(): string | null {
  try {
    const raw = window.sessionStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as { token?: string };
      if (parsed && typeof parsed.token === 'string' && parsed.token.length > 0) {
        return parsed.token;
      }
    } catch {
      // Token stored as plain string
    }
    return raw;
  } catch {
    return null;
  }
}

export function clearSessionAuthAndRedirect(reason = 'Session expired. Please sign in again.'): void {
  try {
    window.sessionStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    window.sessionStorage.setItem('operator_session_notice', reason);
  } catch {
    // Ignore storage access errors in restricted contexts
  }

  window.dispatchEvent(
    new CustomEvent('operator:unauthorized', {
      detail: { reason },
    })
  );

  if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
    window.location.replace('/login');
  }
}

export const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20_000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    rateLimiter.acquire();

    // Correlates a request with backend logs. randomUUID needs a secure context, so fall back when absent.
    config.headers = config.headers ?? {};
    config.headers['X-Request-Id'] =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

    const token = readSessionToken();
    if (token) {
      config.headers = config.headers ?? {};
      if (!config.headers.Authorization) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }

    return config;
  },
  (error: unknown) => Promise.reject(error)
);

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiErrorPayload>) => {
    const status = error.response?.status ?? error.status;
    const requestUrl = error.config?.url ?? '';
    const isAuthEndpoint =
      requestUrl.includes('/auth/login') || requestUrl.includes('/auth/mfa');

    if (status === 401 && !isAuthEndpoint) {
      clearSessionAuthAndRedirect('Authentication token rejected or expired (401)');
    }

    return Promise.reject(error);
  }
);

export function getResolvedApiBase(): string {
  return API_BASE_URL;
}
