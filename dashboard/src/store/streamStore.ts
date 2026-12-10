import { create } from 'zustand';
import type {
  CommandResultEntry,
  StreamChannel,
  StreamChannelBuffer,
  StreamConnectionState,
  StreamFrame,
} from '@/types/stream';

const MAX_FRAMES_PER_CHANNEL = 90;
const MAX_COMMAND_RESULTS = 50;

const createEmptyBuffers = (): Record<StreamChannel, StreamChannelBuffer> => ({
  camera: { active: false, frames: [], lastError: null },
  screen: { active: false, frames: [], lastError: null },
  mic: { active: false, frames: [], lastError: null },
});

export interface StreamStoreState {
  buffers: Record<string, Record<StreamChannel, StreamChannelBuffer>>;
  connectionState: StreamConnectionState;
  setConnectionState: (state: StreamConnectionState) => void;
  setChannelActive: (deviceId: string, channel: StreamChannel, active: boolean) => void;
  setChannelError: (deviceId: string, channel: StreamChannel, error: string | null) => void;
  appendFrame: (frame: StreamFrame) => void;
  clearChannel: (deviceId: string, channel: StreamChannel) => void;
  clearDeviceStreams: (deviceId: string) => void;
  commandResults: Record<string, CommandResultEntry[]>;
  pushCommandResult: (entry: CommandResultEntry) => void;
}

export const useStreamStore = create<StreamStoreState>((set) => ({
  buffers: {},
  connectionState: 'disconnected',
  commandResults: {},

  pushCommandResult: (entry) =>
    set((state) => {
      const previous = state.commandResults[entry.device_id] ?? [];
      const deduped = previous.filter((item) => {
        if (typeof entry.seq === 'number' && typeof item.seq === 'number') {
          return item.seq !== entry.seq;
        }
        if (entry.task_id && item.task_id) {
          return item.task_id !== entry.task_id;
        }
        return true;
      });
      const next = [entry, ...deduped].slice(0, MAX_COMMAND_RESULTS);
      return {
        commandResults: {
          ...state.commandResults,
          [entry.device_id]: next,
        },
      };
    }),

  setConnectionState: (connectionState) => set({ connectionState }),

  setChannelActive: (deviceId, channel, active) =>
    set((state) => {
      const currentDev = state.buffers[deviceId] ?? createEmptyBuffers();
      return {
        buffers: {
          ...state.buffers,
          [deviceId]: {
            ...currentDev,
            [channel]: {
              ...currentDev[channel],
              active,
              lastError: active ? null : currentDev[channel].lastError,
            },
          },
        },
      };
    }),

  setChannelError: (deviceId, channel, lastError) =>
    set((state) => {
      const currentDev = state.buffers[deviceId] ?? createEmptyBuffers();
      return {
        buffers: {
          ...state.buffers,
          [deviceId]: {
            ...currentDev,
            [channel]: {
              ...currentDev[channel],
              lastError,
            },
          },
        },
      };
    }),

  appendFrame: (frame) =>
    set((state) => {
      const devId = frame.device_id;
      const currentDev = state.buffers[devId] ?? createEmptyBuffers();
      const chBuf = currentDev[frame.channel] ?? { active: true, frames: [], lastError: null };
      const withoutDupSeq =
        typeof frame.seq === 'number'
          ? chBuf.frames.filter((f) => f.seq !== frame.seq)
          : chBuf.frames;
      const nextFrames = [...withoutDupSeq, frame].slice(-MAX_FRAMES_PER_CHANNEL);

      return {
        buffers: {
          ...state.buffers,
          [devId]: {
            ...currentDev,
            [frame.channel]: {
              ...chBuf,
              active: true,
              frames: nextFrames,
              lastError: null,
            },
          },
        },
      };
    }),

  clearChannel: (deviceId, channel) =>
    set((state) => {
      const currentDev = state.buffers[deviceId] ?? createEmptyBuffers();
      return {
        buffers: {
          ...state.buffers,
          [deviceId]: {
            ...currentDev,
            [channel]: {
              ...currentDev[channel],
              frames: [],
            },
          },
        },
      };
    }),

  clearDeviceStreams: (deviceId) =>
    set((state) => ({
      buffers: {
        ...state.buffers,
        [deviceId]: createEmptyBuffers(),
      },
    })),
}));
