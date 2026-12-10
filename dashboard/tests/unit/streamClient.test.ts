import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReconnectingStreamClient } from '@/services/streamClient';

vi.mock('@/lib/operatorSeal', () => ({
  openOperatorFrame: vi.fn((_channel: string, sealedB64: string) => Promise.resolve(sealedB64)),
}));

class MockWebSocket {
  public static instances: MockWebSocket[] = [];
  public readonly url: string;
  public readyState = 0;
  public onopen: (() => void) | null = null;
  public onclose: ((ev: { code?: number; reason?: string }) => void) | null = null;
  public onmessage: ((ev: { data: string }) => void) | null = null;
  public onerror: (() => void) | null = null;
  public sent: string[] = [];

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close(code = 1000, reason = 'closed') {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }

  simulateOpen() {
    this.readyState = 1;
    this.onopen?.();
  }

  simulateMessage(payload: unknown) {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }
}

describe('ReconnectingStreamClient', () => {
  beforeEach(() => {
    MockWebSocket.instances = [];
    vi.stubGlobal('WebSocket', MockWebSocket as unknown as typeof WebSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('connects, transitions to connected, and dispatches frames and events', async () => {
    const states: string[] = [];
    const frames: unknown[] = [];
    const events: unknown[] = [];

    const client = new ReconnectingStreamClient({
      path: '/ws/telemetry',
      token: 'tok-abc',
      onStateChange: (s) => states.push(s),
      onFrame: (f) => frames.push(f),
      onEvent: (e) => events.push(e),
    });

    client.connect();
    expect(states[0]).toBe('connecting');
    expect(MockWebSocket.instances).toHaveLength(1);

    const ws = MockWebSocket.instances[0];
    ws.simulateOpen();
    expect(states).toContain('connected');

    ws.simulateMessage({
      type: 'frame',
      device_id: 'dev-1',
      channel: 'camera',
      seq: 1,
      data_b64: 'aGVsbG8=',
      timestamp: '2026-12-06T00:00:00Z',
    });
    await vi.waitFor(() => expect(frames).toHaveLength(1));

    ws.simulateMessage({
      type: 'event',
      event_type: 'heartbeat',
      device_id: 'dev-1',
      timestamp: '2026-12-06T00:00:01Z',
    });
    expect(events).toHaveLength(1);

    client.disconnect();
    expect(states[states.length - 1]).toBe('disconnected');
  });
});
