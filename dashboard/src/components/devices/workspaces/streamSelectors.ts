import { useStreamStore } from '@/store/streamStore';

// Selectors must return stable references. Returning a fresh `[]` or `{...}`
// on every call makes zustand (v5 + React 19) re-render forever.
const EMPTY_RESULTS: any[] = [];
const EMPTY_CHANNEL = { frames: [] as any[], active: false };

// The store is keyed by device: `commandResults[deviceId]` is that device's
// result list, and `buffers[deviceId][channel]` is its stream buffer.
// Read loosely typed here so the workspaces do not depend on store internals.
export function useCommandResults(deviceId: string): any[] {
  return useStreamStore((s: any) => s.commandResults?.[deviceId] ?? EMPTY_RESULTS) as any[];
}

export function useChannel(
  deviceId: string,
  name: 'camera' | 'mic' | 'screen'
): { frames: any[]; active: boolean } {
  return useStreamStore((s: any) => s.buffers?.[deviceId]?.[name] ?? EMPTY_CHANNEL) as {
    frames: any[];
    active: boolean;
  };
}
