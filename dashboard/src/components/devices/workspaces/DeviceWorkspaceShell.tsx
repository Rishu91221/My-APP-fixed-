import React from 'react';
function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ');
}

export type DeviceWorkspaceTabId = 'overview' | 'camera' | 'screen' | 'mic' | 'commands';

const TABS: { id: DeviceWorkspaceTabId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'camera', label: 'Camera' },
  { id: 'screen', label: 'Screen' },
  { id: 'mic', label: 'Mic' },
  { id: 'commands', label: 'All commands' },
];

export function DeviceWorkspaceTabs({
  active,
  onChange,
}: {
  active: DeviceWorkspaceTabId;
  onChange: (id: DeviceWorkspaceTabId) => void;
}) {
  return (
    <div className="flex gap-1 overflow-x-auto pb-1 border-b border-[#1E293B]">
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onChange(t.id)}
          className={cn(
            'px-3 py-2 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap rounded-t-lg border border-b-0 transition-colors',
            active === t.id
              ? 'bg-[#131B2A] border-[#38BDF8]/40 text-[#38BDF8]'
              : 'bg-transparent border-transparent text-[#94A3B8] hover:text-[#F1F5F9]'
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function WorkspaceCard({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-[#1E293B] bg-[#131B2A] overflow-hidden">
      <div className="px-4 py-3 flex items-start justify-between gap-3 border-b border-[#1E293B]">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#F1F5F9]">{title}</h3>
          {subtitle ? <p className="text-[11px] text-[#64748B] mt-0.5">{subtitle}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap gap-2 shrink-0">{actions}</div> : null}
      </div>
      <div className="p-4">{children}</div>
    </div>
  );
}
