import { useCallback } from 'react';
import { useUiStore, type ToastLevel } from '@/store/uiStore';

export type ToastKind = ToastLevel;

export function useToast() {
  const pushToastToStore = useUiStore((s) => s.pushToast);
  const dismissToast = useUiStore((s) => s.removeToast);
  const clearToasts = useUiStore((s) => s.clearToasts);

  const pushToast = useCallback(
    (type: ToastKind, message: string, durationMs = 4000) => {
      pushToastToStore(type, message, durationMs);
    },
    [pushToastToStore]
  );

  return {
    pushToast,
    dismissToast,
    clearToasts,
  };
}
