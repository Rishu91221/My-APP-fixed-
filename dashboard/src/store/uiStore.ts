import { create } from 'zustand';

export type ToastLevel = 'success' | 'error' | 'warning' | 'info';
export type UiDensity = 'comfortable' | 'compact';

export interface ToastMessage {
  id: string;
  level: ToastLevel;
  message: string;
  durationMs?: number;
}

export interface UiStoreState {
  sidebarCollapsed: boolean;
  mobileMenuOpen: boolean;
  commandPaletteOpen: boolean;
  theme: 'dark';
  density: UiDensity;
  toasts: ToastMessage[];
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setMobileMenuOpen: (open: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setDensity: (density: UiDensity) => void;
  pushToast: (level: ToastLevel, message: string, durationMs?: number) => void;
  removeToast: (id: string) => void;
  clearToasts: () => void;
}

export const useUiStore = create<UiStoreState>((set) => ({
  sidebarCollapsed: false,
  mobileMenuOpen: false,
  commandPaletteOpen: false,
  theme: 'dark',
  density: 'comfortable',
  toasts: [],

  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
  setMobileMenuOpen: (mobileMenuOpen) => set({ mobileMenuOpen }),
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setDensity: (density) => set({ density }),

  pushToast: (level, message, durationMs = 4500) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    set((s) => ({
      toasts: [...s.toasts.slice(-4), { id, level, message, durationMs }],
    }));
    if (durationMs > 0) {
      window.setTimeout(() => {
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
      }, durationMs);
    }
  },

  removeToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  clearToasts: () => set({ toasts: [] }),
}));
