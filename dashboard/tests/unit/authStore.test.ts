import { beforeEach, describe, expect, it } from 'vitest';
import { useAuthStore } from '@/store/authStore';

describe('useAuthStore', () => {
  beforeEach(() => {
    useAuthStore.getState().logout();
    useAuthStore.getState().clearSessionNotice();
  });

  it('starts unauthenticated with null token', () => {
    const state = useAuthStore.getState();
    expect(state.token).toBeNull();
    expect(state.user).toBeNull();
  });

  it('stores token and operator user profile on setSession', () => {
    useAuthStore.getState().setSession('jwt-token-123', {
      id: 'op-1',
      username: 'admin',
      role: 'operator',
    });

    const state = useAuthStore.getState();
    expect(state.token).toBe('jwt-token-123');
    expect(state.user?.username).toBe('admin');
    expect(state.sessionNotice).toBeNull();
  });

  it('clears token and records notice on logout', () => {
    useAuthStore.getState().setSession('jwt-token-123', {
      id: 'op-1',
      username: 'admin',
    });

    useAuthStore.getState().logout('Session expired');
    const state = useAuthStore.getState();
    expect(state.token).toBeNull();
    expect(state.user).toBeNull();
    expect(state.sessionNotice).toBe('Session expired');
  });
});
