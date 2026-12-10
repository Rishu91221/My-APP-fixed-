import { create } from 'zustand';
import { AUTH_TOKEN_STORAGE_KEY, AUTH_USER_STORAGE_KEY } from '@/lib/constants';
import type { OperatorUser } from '@/types/auth';

const SESSION_NOTICE_KEY = 'operator_session_notice';

function readStoredToken(): string | null {
  try {
    const raw = window.sessionStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    return raw && raw.trim().length > 0 ? raw : null;
  } catch {
    return null;
  }
}

function isOperatorUser(value: unknown): value is OperatorUser {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return typeof v.id === 'string' && typeof v.email === 'string' && typeof v.role === 'string';
}

function readStoredUser(): OperatorUser | null {
  try {
    const raw = window.sessionStorage.getItem(AUTH_USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isOperatorUser(parsed)) {
      window.sessionStorage.removeItem(AUTH_USER_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    try {
      window.sessionStorage.removeItem(AUTH_USER_STORAGE_KEY);
    } catch {
      // ignore
    }
    return null;
  }
}

function readStoredNotice(): string | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_NOTICE_KEY);
    return raw && raw.trim().length > 0 ? raw : null;
  } catch {
    return null;
  }
}

const SESSION_STARTED_KEY = 'op_session_started_at';

function readStoredSessionStart(): number | null {
  try {
    const raw = Number(window.sessionStorage.getItem(SESSION_STARTED_KEY));
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  } catch {
    return null;
  }
}

function writeStoredSessionStart(startedAt: number | null): void {
  try {
    if (startedAt) {
      window.sessionStorage.setItem(SESSION_STARTED_KEY, String(startedAt));
    } else {
      window.sessionStorage.removeItem(SESSION_STARTED_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function writeStoredSession(token: string | null, user: OperatorUser | null): void {
  try {
    if (token) {
      window.sessionStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }

    if (user) {
      window.sessionStorage.setItem(AUTH_USER_STORAGE_KEY, JSON.stringify(user));
    } else {
      window.sessionStorage.removeItem(AUTH_USER_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or privacy restrictions
  }
}

export interface AuthStoreState {
  token: string | null;
  user: OperatorUser | null;
  mfaChallengeToken: string | null;
  lastActivityAt: number;
  sessionStartedAt: number | null;
  sessionNotice: string | null;
  setSession: (token: string, user: OperatorUser) => void;
  setUser: (user: OperatorUser | null) => void;
  setMfaChallenge: (challengeToken: string | null) => void;
  touchActivity: (timestamp?: number) => void;
  clearSessionNotice: () => void;
  logout: (notice?: string) => void;
}

export const useAuthStore = create<AuthStoreState>((set) => {
  if (typeof window !== 'undefined') {
    window.addEventListener('operator:unauthorized', (ev: Event) => {
      const detail = (ev as CustomEvent<{ reason?: string }>).detail;
      writeStoredSession(null, null);
      set({
        token: null,
        user: null,
        mfaChallengeToken: null,
        sessionNotice: detail?.reason ?? 'Session expired',
      });
    });
  }

  return {
    token: readStoredToken(),
    user: readStoredUser(),
    mfaChallengeToken: null,
    lastActivityAt: Date.now(),
    sessionStartedAt: readStoredSessionStart(),
    sessionNotice: readStoredNotice(),

    setSession: (token, user) => {
      writeStoredSession(token, user);
      const startedAt = Date.now();
      writeStoredSessionStart(startedAt);
      try {
        window.sessionStorage.removeItem(SESSION_NOTICE_KEY);
      } catch {
        // Ignore storage errors
      }
      set({
        token,
        user,
        mfaChallengeToken: null,
        lastActivityAt: Date.now(),
        sessionStartedAt: startedAt,
        sessionNotice: null,
      });
    },

    setUser: (user) => {
      writeStoredSession(readStoredToken(), user);
      set({ user });
    },

    setMfaChallenge: (mfaChallengeToken) => set({ mfaChallengeToken }),

    touchActivity: (timestamp = Date.now()) => set({ lastActivityAt: timestamp }),

    clearSessionNotice: () => {
      try {
        window.sessionStorage.removeItem(SESSION_NOTICE_KEY);
      } catch {
        // Ignore storage errors
      }
      set({ sessionNotice: null });
    },

    logout: (notice) => {
      writeStoredSession(null, null);
      writeStoredSessionStart(null);
      if (notice) {
        try {
          window.sessionStorage.setItem(SESSION_NOTICE_KEY, notice);
        } catch {
          // Ignore storage errors
        }
      }
      set({
        token: null,
        user: null,
        mfaChallengeToken: null,
        sessionStartedAt: null,
        sessionNotice: notice ?? null,
      });
    },
  };
});
