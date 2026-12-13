import { CommandResultView } from '@/components/devices/ResultViewers';
import { WorkspaceCard } from './DeviceWorkspaceShell';
import { useModuleRunner } from './useModuleRunner';

const CAPS = [
  'device_admin_status', 'device_admin_enable', 'device_admin_lock',
  'device_admin_wipe', 'device_admin_camera',
  'do_status', 'do_lock', 'do_reboot', 'do_wipe', 'do_kiosk', 'do_provision',
  'do_grant_permission', 'do_hide_app', 'do_restriction', 'work_profile_status',
];

type Props = { deviceId: string; disabled?: boolean };

export function AdminWorkspace({ deviceId, disabled }: Props) {
  const { run, busy, error, results } = useModuleRunner(deviceId, CAPS);
  const btn = 'px-3 py-1.5 rounded-lg border border-[#1E293B] text-[11px] text-[#F1F5F9] disabled:opacity-40';
  const danger = 'px-3 py-1.5 rounded-lg bg-[#F43F5E]/10 border border-[#F43F5E]/40 text-[11px] text-[#F43F5E] font-semibold disabled:opacity-40';

  return (
    <div className="space-y-4 font-mono">
      <WorkspaceCard
        title="Device Admin & Owner"
        subtitle="Admin APIs need DA active; do_* need Device Owner. Destructive ops may require approval."
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('device_admin_status', {})}>
              Admin status
            </button>
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('do_status', {})}>
              DO status
            </button>
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('work_profile_status', {})}>
              Work profile
            </button>
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('device_admin_lock', {})}>
              Admin lock
            </button>
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('do_lock', {})}>
              DO lock
            </button>
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('do_reboot', {})}>
              DO reboot
            </button>
            <button type="button" disabled={disabled || busy} className={danger} onClick={() => {
                if (window.confirm('Wipe the device? This cannot be undone.')) void run('device_admin_wipe', {});
              }}>
              Admin wipe
            </button>
          </div>
        }
      >
        {error && <div className="mb-3 text-[11px] text-[#F43F5E]">{error}</div>}
        <ResultList results={results} />
      </WorkspaceCard>
    </div>
  );
}

function ResultList({ results }: { results: any[] }) {
  if (!results.length) return <div className="text-[11px] text-[#64748B] py-8 text-center">No admin results yet.</div>;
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
