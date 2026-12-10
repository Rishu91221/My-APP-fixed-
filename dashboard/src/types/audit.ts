export type LootKind =
  | 'image'
  | 'video'
  | 'audio'
  | 'sms_dump'
  | 'screen'
  | 'file'
  | 'contacts'
  | 'call_log'
  | 'keylog'
  | 'archive'
  | string;

export interface LootArtifact {
  id: string;
  device_id: string;
  device_label?: string;
  task_id?: string;
  kind: LootKind;
  filename?: string;
  mime_type?: string;
  review_state?: string;
  size_bytes: number;
  sha256?: string;
  encrypted?: boolean;
  created_at?: string;
  metadata?: Record<string, unknown>;
}

export interface LootDecryptResponse {
  id: string;
  content_b64?: string;
  plaintext?: string;
  content_text?: string;
  data_b64?: string;
  mime_type?: string;
  filename?: string;
}

export interface AuditEntry {
  seq: number;
  action: string;
  actor: string;
  target_id?: string;
  prev_hash: string;
  entry_hash: string;
  signature?: string;
  timestamp?: string;
  details?: Record<string, unknown>;
}

export interface ChainVerifyReport {
  valid: boolean;
  checked_entries: number;
  merkle_root?: string;
  broken_at_seq?: number | null;
  verified_at?: string;
}

export interface MerkleProofNode {
  position: 'left' | 'right';
  hash: string;
}

export interface MerkleProofData {
  seq: number;
  leaf_hash: string;
  root_hash: string;
  proof: MerkleProofNode[];
  verified?: boolean;
}

export interface DeadmanShareHolder {
  index: number;
  label?: string;
  holder?: string;
  status?: 'available' | 'used' | 'pending' | string;
}

export interface DeadmanStatus {
  armed: boolean;
  threshold: number;
  total_shares: number;
  last_heartbeat_at?: string;
  next_heartbeat_due_at?: string;
  timeout_seconds?: number;
  share_holders?: DeadmanShareHolder[];
}

export interface DeadmanRecoverRequest {
  shares: string[];
}

export interface DeadmanRecoverResponse {
  recovered: boolean;
  recovered_secret?: string;
  disarmed?: boolean;
  message?: string;
}
