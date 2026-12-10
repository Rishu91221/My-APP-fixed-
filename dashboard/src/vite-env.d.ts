/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE?: string;
  readonly VITE_WS_BASE?: string;
  readonly VITE_APP_ENV?: string;
  readonly VITE_IDLE_TIMEOUT_MS?: string;
  readonly VITE_RATE_LIMIT_PER_MIN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
