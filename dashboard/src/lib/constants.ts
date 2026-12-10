export const APP_ROUTES = {
  login: '/login',
  overview: '/',
  devices: '/devices',
  deviceDetail: '/devices/:id',
  tasks: '/tasks',
  loot: '/loot',
  audit: '/audit',
  deadman: '/deadman',
  deviceOwner: '/device-owner',
} as const;

export const POLL_INTERVALS = {
  devicesMs: 15_000,
  deviceDetailMs: 10_000,
  tasksMs: 8_000,
  taskDetailMs: 5_000,
  auditMs: 20_000,
  deadmanMs: 15_000,
  lootMs: 20_000,
} as const;

export const STREAM_LIMITS = {
  maxBufferedFramesPerChannel: 120,
  maxLiveEvents: 200,
  reconnectBaseDelayMs: 1_000,
  reconnectMaxDelayMs: 30_000,
} as const;

export const STORAGE_KEYS = {
  authNotice: 'op_auth_notice',
  taskFilters: 'op_task_filters',
  uiPreferences: 'op_ui_prefs',
} as const;

// Values come from Vite env vars; the fallbacks are defaults chosen here, not taken from the source.
// Accepts both VITE_API_BASE and VITE_API_BASE_URL to prevent config mismatches.
export const API_BASE_URL: string = 
  import.meta.env.VITE_API_BASE_URL ?? 
  import.meta.env.VITE_API_BASE ?? 
  '/api/v1';

// Accepts both VITE_WS_BASE and VITE_WS_BASE_URL.
export const WS_BASE_URL: string = 
  import.meta.env.VITE_WS_BASE_URL ?? 
  import.meta.env.VITE_WS_BASE ?? 
  '';

export const AUTH_TOKEN_STORAGE_KEY = 'op_auth_token';
export const AUTH_USER_STORAGE_KEY = 'op_auth_user';
export const RATE_LIMIT_PER_MIN: number = Number(import.meta.env.VITE_RATE_LIMIT_PER_MIN ?? 120);

/** Minutes of inactivity before sign-out. Set VITE_IDLE_TIMEOUT_MINUTES to override (default 30). */
const idleMinutes = Number(import.meta.env.VITE_IDLE_TIMEOUT_MINUTES ?? 30);
export const IDLE_TIMEOUT_MS: number =
  (Number.isFinite(idleMinutes) && idleMinutes > 0 ? idleMinutes : 30) * 60_000;

/** Hard cap on a session regardless of activity. */
export const ABSOLUTE_SESSION_MS: number = 12 * 60 * 60_000;
