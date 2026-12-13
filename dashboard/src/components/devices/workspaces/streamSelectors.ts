import { useStreamStore } from '@/store/streamStore';

// Selectors must return stable references. Returning a fresh `[]` or `{...}`
// on every call makes zustand (v5 + React 19) re-render forever.
const EMPTY_RESULTS: any[] = [];
const EMPTY_CHANNEL = { frames: [] as any[], active: false };

// The store typings do not currently expose `commandResults` or `channels`
// (see build errors), so these hooks read them through a loosely typed state.
// Tighten this once StreamStoreState declares both fields.
export function useCommandResults(): any[] {
  return useStreamStore((s: any) => s.commandResults ?? EMPTY_RESULTS) as any[];
}

export function useChannel(name: 'camera' | 'mic' | 'screen'): { frames: any[]; active: boolean } {
  return useStreamStore((s: any) => s.channels?.[name] ?? EMPTY_CHANNEL) as {
    frames: any[];
    active: boolean;
  };
}
