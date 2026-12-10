export type StreamChannel = 'camera' | 'screen' | 'mic';

export type StreamConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface StreamFrame {
  device_id: string;
  channel: StreamChannel;
  seq: number;
  timestamp: string;
  data_b64: string;
  mime_type?: string;
  width?: number;
  height?: number;
  sample_rate?: number;
  channels?: number;
}

export interface StreamControlCommand {
  channel: StreamChannel;
  action: 'start' | 'stop';
  options?: Record<string, unknown>;
}

export interface StreamChannelBuffer {
  active: boolean;
  frames: StreamFrame[];
  lastError?: string | null;
}

export type StreamQuality = 'low' | 'medium' | 'high';

/** Decrypted result of a dispatched command, delivered over the live stream as a `cmd_result` frame. */
export interface CommandResultPayload {
  task_id: string;
  capability: string;
  ok: boolean;
  result?: unknown;
  error?: string;
}

export interface CommandResultEntry extends CommandResultPayload {
  device_id: string;
  seq: number;
  timestamp: string;
}
