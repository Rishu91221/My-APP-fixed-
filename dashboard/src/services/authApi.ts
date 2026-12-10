import { apiClient } from './apiClient';
import type {
  LoginRequest,
  LoginResponse,
  MfaVerifyRequest,
  OperatorUser,
} from '@/types/auth';

export interface ChangePasswordRequest {
  current_password: string;
  new_password: string;
}

export interface RegenerateMfaResponse {
  secret_hex: string;
  mfa_enabled: boolean;
}

function normalizeUser(raw?: OperatorUser | null): OperatorUser {
  return {
    id: raw?.id || raw?.email || raw?.username || 'operator',
    email: raw?.email,
    username: raw?.username || raw?.email || raw?.id || 'operator',
    role: raw?.role || 'operator',
    mfa_enabled: Boolean(raw?.mfa_enabled),
    permissions: raw?.permissions ?? [],
    last_login_at: raw?.last_login_at,
  };
}

export const authApi = {
  login: async (payload: LoginRequest): Promise<{
    token: string;
    mfaRequired: boolean;
    challengeToken?: string;
    operator: OperatorUser;
  }> => {
    const body = {
      email: payload.email ?? payload.operator_id,
      operator_id: payload.operator_id ?? payload.email,
      password: payload.password ?? payload.passphrase,
      passphrase: payload.passphrase ?? payload.password,
      ...(payload.mfa_code ? { mfa_code: payload.mfa_code } : {}),
    };

    const res = await apiClient.post<LoginResponse>('/auth/login', body);
    const data = res.data ?? {};
    const token = data.token ?? data.access_token ?? '';
    const topLevelRole = (data as { role?: string }).role;
    const operator = normalizeUser(
      data.operator ?? data.user ?? (topLevelRole ? ({ role: topLevelRole } as OperatorUser) : null)
    );

    return {
      token,
      mfaRequired: Boolean(data.mfa_required),
      challengeToken: data.challenge_token,
      operator,
    };
  },

  verifyMfa: async (payload: MfaVerifyRequest): Promise<{
    token: string;
    operator: OperatorUser;
  }> => {
    const res = await apiClient.post<LoginResponse>('/auth/mfa/verify', payload);
    const data = res.data ?? {};
    const token = data.token ?? data.access_token ?? '';
    const operator = normalizeUser(data.operator ?? data.user);
    return { token, operator };
  },

  logout: async (): Promise<void> => {
    try {
      await apiClient.post('/auth/logout');
    } catch {
      // Server-side logout best-effort before local session teardown
    }
  },

  me: async (): Promise<OperatorUser> => {
    const res = await apiClient.get<{ user?: OperatorUser; operator?: OperatorUser } & OperatorUser>(
      '/auth/me'
    );
    return normalizeUser(res.data.user ?? res.data.operator ?? res.data);
  },

  changePassword: async (payload: ChangePasswordRequest): Promise<{ ok: boolean; message?: string }> => {
    const res = await apiClient.post<{ ok?: boolean; message?: string }>('/auth/password', payload);
    return {
      ok: res.data?.ok ?? true,
      message: res.data?.message ?? 'Password updated',
    };
  },

  // Stages a new secret. It is active only after confirmMfa accepts a code from the authenticator app.
  regenerateMfa: async (): Promise<{
    pending?: boolean;
    secret_base32?: string;
    otpauth_uri?: string;
  }> => {
    const res = await apiClient.post<{
      pending?: boolean;
      secret_base32?: string;
      otpauth_uri?: string;
    }>('/auth/mfa/regenerate');
    return res.data ?? {};
  },

  confirmMfa: async (code: string): Promise<{ ok?: boolean; token?: string; mfa_enabled?: boolean }> => {
    const res = await apiClient.post<{ ok?: boolean; token?: string; mfa_enabled?: boolean }>(
      '/auth/mfa/confirm',
      { code },
    );
    return res.data ?? {};
  },

  createOperator: async (payload: {
    email: string;
    password: string;
    role?: string;
  }): Promise<{ ok: boolean; id?: string; email?: string; role?: string }> => {
    const res = await apiClient.post<{
      ok: boolean;
      id?: string;
      email?: string;
      role?: string;
    }>('/auth/operators', payload);
    return res.data ?? { ok: true };
  },
};
