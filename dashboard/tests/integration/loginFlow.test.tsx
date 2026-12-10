import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LoginForm } from '@/components/auth/LoginForm';
import { apiClient } from '@/services/apiClient';
import { useAuthStore } from '@/store/authStore';

describe('LoginFlow integration', () => {
  it('submits operator credentials and updates auth store session', async () => {
    useAuthStore.getState().logout();
    const onSuccess = vi.fn();

    const loginSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({
      data: { token: 'session-jwt-999', role: 'admin', mfa_required: false },
    });

    render(<LoginForm onSuccess={onSuccess} />);

    const usernameInput = screen.getByPlaceholderText(/operator/i);
    const passwordInput = screen.getByPlaceholderText(/••••••••/);
    const submitBtn = screen.getByRole('button', { name: /sign in/i });

    fireEvent.change(usernameInput, { target: { value: 'operator' } });
    fireEvent.change(passwordInput, { target: { value: 'SecretPass123!' } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(loginSpy).toHaveBeenCalledTimes(1);
      expect(useAuthStore.getState().token).toBe('session-jwt-999');
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });
  });
});
