import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useUiStore } from '@/store/uiStore';
import type { ToastLevel } from '@/store/uiStore';

const STYLE_MAP: Record<ToastLevel, { border: string; icon: React.ReactNode }> = {
  success: {
    border: 'border-[#22C55E]/50',
    icon: <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0" />,
  },
  error: {
    border: 'border-[#F43F5E]/50',
    icon: <AlertCircle className="w-4 h-4 text-[#F43F5E] shrink-0" />,
  },
  warning: {
    border: 'border-[#F59E0B]/50',
    icon: <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0" />,
  },
  info: {
    border: 'border-[#38BDF8]/50',
    icon: <Info className="w-4 h-4 text-[#38BDF8] shrink-0" />,
  },
};

export function Toast() {
  const toasts = useUiStore((s) => s.toasts);
  const removeToast = useUiStore((s) => s.removeToast);

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-full max-w-sm px-3 sm:px-0 pointer-events-none font-mono"
    >
      {toasts.map((item) => {
        const cfg = STYLE_MAP[item.level] ?? STYLE_MAP.info;
        const live = item.level === 'error' ? 'assertive' : 'polite';
        return (
          <div
            key={item.id}
            role="status"
            aria-live={live}
            className={`pointer-events-auto animate-fade-in-up flex items-start justify-between gap-3 p-3 rounded-lg bg-[#131B2A] border ${cfg.border} shadow-2xl text-xs`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <span className="mt-0.5">{cfg.icon}</span>
              <span className="text-[#F1F5F9] break-words leading-relaxed">{item.message}</span>
            </div>
            <button
              type="button"
              onClick={() => removeToast(item.id)}
              aria-label="Dismiss toast"
              className="text-[#94A3B8] hover:text-[#F1F5F9] shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
