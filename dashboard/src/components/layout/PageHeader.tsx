import React from 'react';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  description?: React.ReactNode;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
}

export function PageHeader({ title, subtitle, description, badge, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#1E293B] font-mono">
      <div className="min-w-0 space-y-1">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1 className="text-base sm:text-lg font-bold tracking-wide text-[#F1F5F9] truncate">
            {title}
          </h1>
          {badge}
        </div>
        {subtitle && <p className="text-xs text-[#94A3B8]">{subtitle}</p>}
        {description && <div className="text-xs text-[#94A3B8]">{description}</div>}
      </div>

      {actions && <div className="flex items-center gap-2 shrink-0 flex-wrap">{actions}</div>}
    </div>
  );
}
