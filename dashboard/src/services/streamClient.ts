import { openOperatorFrame } from '@/lib/operatorSeal';
import { WS_BASE_URL } from '@/lib/constants';
import type {
  StreamChannel,
  StreamConnectionState,
  StreamControlCommand,
  StreamFrame,
} from '@/types/stream';
import type { TelemetryEventMessage } from '@/types/api';

const EVENT_TO_CHANNEL: Record<string, StreamChannel> = {
  camera_frame: 'camera',
  screen_frame: 'screen',
  mic_ogg_opus: 'mic',
};

const VALID_CHANNELS = new Set<StreamChannel>(['camera', 'screen', 'mic']);
const PING_INTERVAL_MS = 30_000;
const STABLE_CONNECTION_MS = 10_000;

export interface StreamClientOptions {
  path?: string;
  token?: string | null;
  deviceId?: string;
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  onStateChange?: (state: StreamConnectionState, attempt: number) => void;
  onFrame?: (frame: StreamFrame) => void;
  onCommandResult?: (frame: {
    device_id: string;
    seq: number;
    timestamp: string;
    data_b64: string;
  }) => void;
  onEvent?: (event: TelemetryEventMessage) => void;
  onRawMessage?: (data: unknown) => void;
}

export class ReconnectingStreamClient {
  private readonly options: StreamClientOptions;
  private socket: WebSocket | null = null;
  private activeDeviceId: string | undefined;
  private reconnectTimer: number | null = null;
  private retryAttempt = 0;
  private stableTimer: number | null = null;
  private pingTimer: number | null = null;
  private manuallyClosed = false;
  private state: StreamConnectionState = 'disconnected';

  constructor(options: StreamClientOptions) {
    this.options = options;
    this.activeDeviceId = options.deviceId;
  }

  getState(): StreamConnectionState {
    return this.state;
  }

  private setState(next: StreamConnectionState): void {
    this.state = next;
    this.options.onStateChange?.(next, this.retryAttempt);
  }

  private buildSocketUrl(): string {
    const rawPath = this.options.path ?? '/api/v1/ws';
    const cleanPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;

    if (WS_BASE_URL && /^wss?:\/\//i.test(WS_BASE_URL)) {
      const normalizedBase = WS_BASE_URL.replace(/\/+$/, '');
      if (normalizedBase.endsWith('/ws') && cleanPath.startsWith('/ws')) {
        return `${normalizedBase}${cleanPath.slice(3)}`;
      }
      if (normalizedBase.includes('/api/v1') && cleanPath.startsWith('/api/v1')) {
        return `${normalizedBase.replace(/\/api\/v1.*$/, '')}${cleanPath}`;
      }
      return `${normalizedBase}${cleanPath}`;
    }

    if (typeof window !== 'undefined') {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${proto}//${window.location.host}${cleanPath}`;
    }

    return `ws://127.0.0.1:8000${cleanPath}`;
  }

  private buildProtocols(): string[] {
    const protocols: string[] = ['operator-stream.v1'];
    if (this.options.token) {
      const sanitized = this.options.token.replace(/[^A-Za-z0-9._-]/g, '');
      if (sanitized.length > 0) {
        protocols.push(`bearer.${sanitized}`);
      }
    }
    return protocols;
  }

  private sendSubscribe(deviceId?: string | null): void {
    const id = deviceId ?? this.activeDeviceId ?? this.options.deviceId;
    if (!id || !this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    this.sendJson({
      cmd: 'subscribe',
      device_id: id,
    });
  }

  private startPingLoop(): void {
    this.clearPingTimer();
    this.pingTimer = window.setInterval(() => {
      if (this.socket?.readyState === WebSocket.OPEN) {
        this.sendJson({ type: 'ping', ts: Date.now() });
      }
    }, PING_INTERVAL_MS);
  }

  private clearPingTimer(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  connect(): void {
    this.manuallyClosed = false;
    this.clearReconnectTimer();

    if (
      this.socket &&
      (this.socket.readyState === WebSocket.OPEN ||
        this.socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const url = this.buildSocketUrl();
    const protocols = this.buildProtocols();
    this.setState(this.retryAttempt > 0 ? 'reconnecting' : 'connecting');

    try {
      const ws = new WebSocket(url, protocols);
      this.socket = ws;

      ws.onopen = () => {
        if (this.manuallyClosed || this.socket !== ws) {
          try {
            ws.close(1000, 'Client closed');
          } catch {}
          return;
        }

        this.clearStableTimer();
        this.stableTimer = window.setTimeout(() => {
          this.retryAttempt = 0;
          this.stableTimer = null;
        }, STABLE_CONNECTION_MS);

        this.setState('connected');
        this.sendSubscribe(this.activeDeviceId);
        this.startPingLoop();
      };

      ws.onmessage = (event: MessageEvent) => {
        if (this.manuallyClosed || this.socket !== ws) return;

        if (typeof event.data !== 'string') {
          this.options.onRawMessage?.(event.data);
          return;
        }

        try {
          const parsed = JSON.parse(event.data) as Record<string, unknown>;

          const sealChannel =
            typeof parsed.channel === 'string'
              ? parsed.channel
              : typeof parsed.type === 'string'
                ? parsed.type
                : typeof parsed.event_type === 'string'
                  ? parsed.event_type
                  : null;

          const payloadObj =
            parsed.payload && typeof parsed.payload === 'object'
              ? (parsed.payload as Record<string, unknown>)
              : null;

          const dataB64 =
            typeof parsed.data_b64 === 'string'
              ? parsed.data_b64
              : typeof payloadObj?.data_b64 === 'string'
                ? (payloadObj.data_b64 as string)
                : null;

          if (sealChannel && dataB64) {
            const candidateChannel =
              EVENT_TO_CHANNEL[sealChannel] ?? (sealChannel as StreamChannel);
            const uiChannel =
              sealChannel !== 'cmd_result' && VALID_CHANNELS.has(candidateChannel)
                ? candidateChannel
                : undefined;

            if (sealChannel !== 'cmd_result' && !uiChannel) {
              return;
            }

            const deviceId =
              typeof parsed.device_id === 'string'
                ? parsed.device_id
                : this.activeDeviceId ?? this.options.deviceId ?? 'unknown';
            const seq = typeof parsed.seq === 'number' ? parsed.seq : Date.now();
            const timestamp =
              typeof parsed.timestamp === 'string'
                ? parsed.timestamp
                : new Date().toISOString();

            void openOperatorFrame(sealChannel, dataB64)
              .then((plainB64) => {
                if (this.manuallyClosed || this.socket !== ws) return;
                this.options.onRawMessage?.(parsed);

                if (sealChannel === 'cmd_result') {
                  this.options.onCommandResult?.({
                    device_id: deviceId,
                    seq,
                    timestamp,
                    data_b64: plainB64,
                  });
                  return;
                }

                if (!uiChannel) return;

                const frame: StreamFrame = {
                  device_id: deviceId,
                  channel: uiChannel,
                  seq,
                  timestamp,
                  data_b64: plainB64,
                  mime_type:
                    typeof parsed.mime_type === 'string' ? parsed.mime_type : undefined,
                  width: typeof parsed.width === 'number' ? parsed.width : undefined,
                  height: typeof parsed.height === 'number' ? parsed.height : undefined,
                  sample_rate:
                    typeof parsed.sample_rate === 'number' ? parsed.sample_rate : undefined,
                  channels:
                    typeof parsed.channels === 'number' ? parsed.channels : undefined,
                };
                this.options.onFrame?.(frame);
              })
              .catch(() => {
                console.warn('dropped device event that could not be opened', sealChannel);
              });
            return;
          }

          this.options.onRawMessage?.(parsed);

          if (typeof parsed.event_type === 'string' || typeof parsed.type === 'string') {
            if (parsed.ok === true && parsed.subscribed_device !== undefined) {
              return;
            }
            const evt: TelemetryEventMessage = {
              id: typeof parsed.id === 'string' ? parsed.id : undefined,
              event_type:
                typeof parsed.event_type === 'string'
                  ? parsed.event_type
                  : String(parsed.type),
              device_id:
                typeof parsed.device_id === 'string'
                  ? parsed.device_id
                  : this.activeDeviceId ?? this.options.deviceId,
              task_id: typeof parsed.task_id === 'string' ? parsed.task_id : undefined,
              timestamp:
                typeof parsed.timestamp === 'string'
                  ? parsed.timestamp
                  : new Date().toISOString(),
              summary: typeof parsed.summary === 'string' ? parsed.summary : undefined,
              payload: payloadObj ?? parsed,
            };
            this.options.onEvent?.(evt);
          }
        } catch {
          this.options.onRawMessage?.(event.data);
        }
      };

      ws.onerror = () => {
        if (!this.manuallyClosed && this.socket === ws) {
          this.setState('error');
        }
      };

      ws.onclose = () => {
        if (this.socket === ws) {
          this.socket = null;
        }
        this.clearStableTimer();
        this.clearPingTimer();

        if (this.manuallyClosed) {
          this.setState('disconnected');
          return;
        }
        this.scheduleReconnect();
      };
    } catch {
      this.setState('error');
      if (!this.manuallyClosed) {
        this.scheduleReconnect();
      }
    }
  }

  private scheduleReconnect(): void {
    const maxRetries = this.options.maxRetries ?? 12;
    if (this.retryAttempt >= maxRetries) {
      this.setState('disconnected');
      return;
    }

    const baseDelay = this.options.baseDelayMs ?? 1_000;
    const maxDelay = this.options.maxDelayMs ?? 30_000;
    const exponential = Math.min(maxDelay, baseDelay * 2 ** this.retryAttempt);
    const jitter = Math.floor(Math.random() * 400);
    const delay = exponential + jitter;

    this.retryAttempt += 1;
    this.setState('reconnecting');

    this.clearReconnectTimer();
    this.reconnectTimer = window.setTimeout(() => {
      if (!this.manuallyClosed) {
        this.connect();
      }
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearStableTimer(): void {
    if (this.stableTimer !== null) {
      window.clearTimeout(this.stableTimer);
      this.stableTimer = null;
    }
  }

  subscribeDevice(deviceId: string): boolean {
    this.activeDeviceId = deviceId;
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.sendSubscribe(deviceId);
      return true;
    }
    return false;
  }

  sendControl(command: StreamControlCommand): boolean {
    const targetDeviceId = this.activeDeviceId ?? this.options.deviceId;
    return this.sendJson({
      type: 'stream_control',
      ...command,
      ...(targetDeviceId ? { device_id: targetDeviceId } : {}),
    });
  }

  sendJson(payload: Record<string, unknown>): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      this.socket.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  disconnect(): void {
    this.manuallyClosed = true;
    this.clearReconnectTimer();
    this.clearStableTimer();
    this.clearPingTimer();

    const currentSocket = this.socket;
    this.socket = null;

    if (currentSocket) {
      currentSocket.onopen = null;
      currentSocket.onmessage = null;
      currentSocket.onerror = null;
      currentSocket.onclose = null;

      if (currentSocket.readyState === WebSocket.OPEN) {
        try {
          currentSocket.close(1000, 'Client disconnect');
        } catch {
          // Ignore close errors
        }
      } else if (currentSocket.readyState === WebSocket.CONNECTING) {
        // Detach listeners first so aborting an unestablished handshake doesn't trigger noisy error state
        try {
          currentSocket.close();
        } catch {
          // Ignore close errors
        }
      }
    }

    this.setState('disconnected');
  }
}
