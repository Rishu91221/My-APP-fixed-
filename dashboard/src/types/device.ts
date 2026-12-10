export type DeviceStatus = 'online' | 'offline' | 'pending' | 'revoked' | 'active' | 'pending_revoke';

export type DevicePlatform = 'android' | 'ios' | 'linux' | 'windows' | 'macos' | 'unknown' | string;

export interface DeviceLocation {
  latitude: number;
  longitude: number;
  lat?: number;
  lng?: number;
  accuracy_m?: number;
  altitude_m?: number;
  speed_mps?: number;
  bearing_deg?: number;
  recorded_at?: string;
}

export interface DeviceRecord {
  id: string;
  label?: string;
  hostname?: string;
  platform: DevicePlatform;
  os_version?: string;
  agent_version?: string;
  status: DeviceStatus;
  battery_pct?: number;
  battery_level?: number;
  signal_strength?: number;
  kernel?: string;
  arch?: string;
  latitude?: number;
  longitude?: number;
  charging?: boolean;
  network_type?: string;
  ip_address?: string;
  last_seen_at?: string;
  enrolled_at?: string;
  location?: DeviceLocation;
  capabilities?: string[];
  metadata?: Record<string, unknown>;
}

export interface EnrollRequest {
  label: string;
  platform: DevicePlatform;
  /** 32-byte operator X25519 public key as 64 hex chars (required by backend). */
  operator_pub_hex: string;
  /** Origin devices will connect to, e.g. https://host. Taken from the page the operator is using. */
  server_url: string;
  tags?: string[];
  hostname?: string;
}

export interface EnrollResponse {
  id?: string;
  label?: string;
  device?: DeviceRecord;
  device_id?: string;
  enrollment_token?: string;
  token?: string;
  qr_payload?: string;
  hmac_key_hex?: string;
  x3dh_psk_hex?: string;
  server_url?: string;
  expires_at?: string;
}

export interface RevokeDeviceRequest {
  reason?: string;
  wipe_on_revoke?: boolean;
  /** Required by backend when wipe_on_revoke is true (device wipe is sensitive). */
  mfa_code?: string;
}
