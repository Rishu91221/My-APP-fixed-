import React from 'react';
import { CommandResultView } from '@/components/devices/ResultViewers';
import { WorkspaceCard } from './DeviceWorkspaceShell';
import { useModuleRunner } from './useModuleRunner';

const CAPS = ['location', 'location_continuous', 'geofence_check'];

type Props = { deviceId: string; disabled?: boolean };

export function LocationWorkspace({ deviceId, disabled }: Props) {
  const { run, busy, error, results } = useModuleRunner(deviceId, CAPS);
  const btn = 'px-3 py-1.5 rounded-lg border border-[#1E293B] text-[11px] text-[#F1F5F9] disabled:opacity-40';
  const primary = 'px-3 py-1.5 rounded-lg bg-[#22C55E]/15 border border-[#22C55E]/40 text-[11px] text-[#22C55E] font-semibold disabled:opacity-40';

  return (
    <div className="space-y-4 font-mono">
      <WorkspaceCard
        title="Location"
        subtitle="Single fix or continuous — map cards when lat/lon present. Grants location permission if needed."
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={disabled || busy} className={primary} onClick={() => void run('location', {})}>
              Get location
            </button>
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('location_continuous', { start: true })}>
              Start continuous
            </button>
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('location_continuous', { start: false })}>
              Stop continuous
            </button>
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('geofence_check', {})}>
              Geofence check
            </button>
          </div>
        }
      >
        {error && <div className="mb-3 text-[11px] text-[#F43F5E]">{error}</div>}
        <ResultList results={results} empty="No location results yet." />
      </WorkspaceCard>
    </div>
  );
}

function ResultList({ results, empty }: { results: any[]; empty: string }) {
  if (!results.length) return <div className="text-[11px] text-[#64748B] py-8 text-center">{empty}</div>;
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
