import { useEffect, useRef } from 'react';
import { ReconnectingStreamClient } from '@/services/streamClient';
import { decodeCommandResult } from '@/lib/commandResult';
import { useAuthStore } from '@/store/authStore';
import { useStreamStore } from '@/store/streamStore';
import { useDeviceStore } from '@/store/deviceStore';

export interface UseDeviceStreamOptions {
  path?: string;
  deviceId?: string;
  enabled?: boolean;
}

export function useDeviceStream(options: UseDeviceStreamOptions = {}) {
  const { path = '/api/v1/ws', deviceId, enabled = true } = options;
  const token = useAuthStore((s) => s.token);
  const setConnectionState = useStreamStore((s) => s.setConnectionState);
  const appendFrame = useStreamStore((s) => s.appendFrame);
  const pushCommandResult = useStreamStore((s) => s.pushCommandResult);
  const pushLiveEvent = useDeviceStore((s) => s.pushLiveEvent);
  const clientRef = useRef<ReconnectingStreamClient | null>(null);

  useEffect(() => {
    if (!enabled || !token) {
      clientRef.current?.disconnect();
      clientRef.current = null;
      setConnectionState('disconnected');
      return;
    }

    const client = new ReconnectingStreamClient({
      path,
      token,
      deviceId,
      onStateChange: (nextState) => {
        setConnectionState(nextState);
      },
      onFrame: (frame) => {
        appendFrame(frame);
      },
      onCommandResult: (raw) => {
        const decoded = decodeCommandResult(raw.data_b64);
        if (!decoded) return;
        pushCommandResult({
          ...decoded,
          device_id: raw.device_id,
          seq: raw.seq,
          timestamp: raw.timestamp,
        });
      },
      onEvent: (evt) => {
        pushLiveEvent(evt);
      },
    });

    clientRef.current = client;
    client.connect();

    return () => {
      client.disconnect();
      clientRef.current = null;
    };
  }, [
    path,
    deviceId,
    enabled,
    token,
    setConnectionState,
    appendFrame,
    pushCommandResult,
    pushLiveEvent,
  ]);

  return {
    client: clientRef.current,
    sendControl: (cmd: Parameters<ReconnectingStreamClient['sendControl']>[0]) =>
      clientRef.current?.sendControl(cmd) ?? false,
  };
}
