import { useCallback } from 'react';
import { authApi } from '@/services/authApi';
import { useAuthStore } from '@/store/authStore';

export function useAuth() {
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const sessionNotice = useAuthStore((s) => s.sessionNotice);
  const setSession = useAuthStore((s) => s.setSession);
  const setUser = useAuthStore((s) => s.setUser);
  const clearSessionNotice = useAuthStore((s) => s.clearSessionNotice);
  const clearLocalSession = useAuthStore((s) => s.logout);

  const logout = useCallback(
    async (notice = 'Signed out') => {
      await authApi.logout();
      clearLocalSession(notice);
    },
    [clearLocalSession]
  );

  return {
    token,
    user,
    isAuthenticated: Boolean(token),
    sessionNotice,
    setSession,
    setUser,
    clearSessionNotice,
    logout,
  };
}
