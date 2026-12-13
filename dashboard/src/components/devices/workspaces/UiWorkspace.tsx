import React, { useState } from 'react';
import { CommandResultView } from '@/components/devices/ResultViewers';
import { WorkspaceCard } from './DeviceWorkspaceShell';
import { useModuleRunner } from './useModuleRunner';

const CAPS = ['ui_tree', 'ui_find', 'ui_action', 'a11y_status', 'keyinject'];

type Props = { deviceId: string; disabled?: boolean };

export function UiWorkspace({ deviceId, disabled }: Props) {
  const { run, busy, error, results } = useModuleRunner(deviceId, CAPS);
  const [action, setAction] = useState('home');
  const btn = 'px-3 py-1.5 rounded-lg border border-[#1E293B] text-[11px] text-[#F1F5F9] disabled:opacity-40';
  const primary = 'px-3 py-1.5 rounded-lg bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[11px] text-[#38BDF8] font-semibold disabled:opacity-40';

  return (
    <div className="space-y-4 font-mono">
      <WorkspaceCard
        title="UI & Accessibility"
        subtitle="Requires Accessibility service enabled on the device"
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('a11y_status', {})}>
              A11y status
            </button>
            <button type="button" disabled={disabled || busy} className={primary} onClick={() => void run('ui_tree', {})}>
              UI tree
            </button>
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('ui_action', { action })}>
              UI action
            </button>
          </div>
        }
      >
        <select
          value={action}
          onChange={(e) => setAction(e.target.value)}
          className="mb-3 px-3 py-2 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-sm text-[#F1F5F9]"
        >
          {['home', 'back', 'recents', 'notifications', 'lock'].map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
        {error && <div className="mb-3 text-[11px] text-[#F43F5E]">{error}</div>}
        <ResultList results={results} />
      </WorkspaceCard>
    </div>
  );
}

function ResultList({ results }: { results: any[] }) {
  if (!results.length) return <div className="text-[11px] text-[#64748B] py-8 text-center">No UI results yet. Enable accessibility if commands fail.</div>;
  return (
    <div className="space-y-3">
      {results.map((r: any, i: number) => (
        <div key={r.seq ?? i} className="rounded-lg border border-[#1E293B] overflow-hidden">
          <div className="px-2 py-1 text-[10px] text-[#64748B] flex justify-between">
            <span>{r.capability}</span>
            <span>{r.timestamp ? new Date(r.timestamp).toLocaleTimeString() : ''}</span>
          </div>
          <div className="p-2"><CommandResultView result={r.result ?? r} /></div>
        </div>
      ))}
    </div>
  );
}
