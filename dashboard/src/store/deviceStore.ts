import { create } from 'zustand';
import type { DeviceRecord } from '@/types/device';
import type { TelemetryEventMessage } from '@/types/api';

const MAX_EVENTS = 150;

export interface DeviceStoreState {
  devices: DeviceRecord[];
  selectedDeviceId: string | null;
  statusFilter: string;
  platformFilter: string;
  searchQuery: string;
  liveEvents: TelemetryEventMessage[];
  setDevices: (devices: DeviceRecord[]) => void;
  upsertDevice: (device: DeviceRecord) => void;
  removeDevice: (deviceId: string) => void;
  setSelectedDeviceId: (id: string | null) => void;
  setStatusFilter: (status: string) => void;
  setPlatformFilter: (platform: string) => void;
  setSearchQuery: (query: string) => void;
  pushLiveEvent: (event: TelemetryEventMessage) => void;
  clearLiveEvents: () => void;
}

export const useDeviceStore = create<DeviceStoreState>((set) => ({
  devices: [],
  selectedDeviceId: null,
  statusFilter: 'ALL',
  platformFilter: 'ALL',
  searchQuery: '',
  liveEvents: [],

  setDevices: (devices) => set({ devices }),

  upsertDevice: (device) =>
    set((state) => {
      const idx = state.devices.findIndex((d) => d.id === device.id);
      if (idx === -1) {
        return { devices: [device, ...state.devices] };
      }
      const next = [...state.devices];
      next[idx] = { ...next[idx], ...device };
      return { devices: next };
    }),

  removeDevice: (deviceId) =>
    set((state) => ({
      devices: state.devices.filter((d) => d.id !== deviceId),
      selectedDeviceId: state.selectedDeviceId === deviceId ? null : state.selectedDeviceId,
    })),

  setSelectedDeviceId: (selectedDeviceId) => set({ selectedDeviceId }),
  setStatusFilter: (statusFilter) => set({ statusFilter }),
  setPlatformFilter: (platformFilter) => set({ platformFilter }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),

  pushLiveEvent: (event) =>
    set((state) => ({
      liveEvents: [event, ...state.liveEvents].slice(0, MAX_EVENTS),
    })),

  clearLiveEvents: () => set({ liveEvents: [] }),
}));
