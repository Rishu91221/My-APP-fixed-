export type OperatorRole = 'admin' | 'operator' | 'auditor' | 'readonly' | string;

export interface OperatorUser {
  id: string;
  email?: string;
  username?: string;
  role: OperatorRole;
  mfa_enabled?: boolean;
  permissions?: string[];
  last_login_at?: string;
}

export interface LoginRequest {
  email?: string;
  operator_id?: string;
  password?: string;
  passphrase?: string;
  mfa_code?: string;
}

export interface MfaVerifyRequest {
  challenge_token: string;
  code: string;
}

export interface LoginResponse {
  token?: string;
  access_token?: string;
  mfa_required?: boolean;
  challenge_token?: string;
  expires_in?: number;
  operator?: OperatorUser;
  user?: OperatorUser;
}

export interface AuthSessionState {
  token: string | null;
  user: OperatorUser | null;
  lastActivityAt: number;
  sessionNotice: string | null;
}
