import React, { useState } from 'react';
import { CommandResultView } from '@/components/devices/ResultViewers';
import { WorkspaceCard } from './DeviceWorkspaceShell';
import { useModuleRunner } from './useModuleRunner';

const CAPS = [
  'shell', 'root_shell', 'root_status', 'ksu_status', 'ksu_exec',
  'ksu_modules', 'ksu_module_install', 'ksu_payload_run', 'proc_list', 'running_services',
];

type Props = { deviceId: string; disabled?: boolean };

export function ShellWorkspace({ deviceId, disabled }: Props) {
  const { run, busy, error, results } = useModuleRunner(deviceId, CAPS);
  const [cmd, setCmd] = useState('id');
  const btn = 'px-3 py-1.5 rounded-lg border border-[#1E293B] text-[11px] text-[#F1F5F9] disabled:opacity-40';
  const primary = 'px-3 py-1.5 rounded-lg bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-[11px] text-[#F59E0B] font-semibold disabled:opacity-40';

  return (
    <div className="space-y-4 font-mono">
      <WorkspaceCard
        title="Shell & Root / KernelSU"
        subtitle="root_shell and ksu_* need root or KernelSU on device"
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('root_status', {})}>
              Root status
            </button>
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('ksu_status', {})}>
              KSU status
            </button>
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('ksu_modules', {})}>
              KSU modules
            </button>
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('shell', { cmd })}>
              Shell
            </button>
            <button type="button" disabled={disabled || busy} className={primary} onClick={() => void run('root_shell', { cmd })}>
              Root shell
            </button>
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('proc_list', {})}>
              Processes
            </button>
          </div>
        }
      >
        <input
          value={cmd}
          onChange={(e) => setCmd(e.target.value)}
          className="w-full mb-3 px-3 py-2 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-sm text-[#F1F5F9]"
          placeholder="command"
        />
        {error && <div className="mb-3 text-[11px] text-[#F43F5E]">{error}</div>}
        <ResultList results={results} />
      </WorkspaceCard>
    </div>
  );
}

function ResultList({ results }: { results: any[] }) {
  if (!results.length) return <div className="text-[11px] text-[#64748B] py-8 text-center">No shell results yet.</div>;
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
