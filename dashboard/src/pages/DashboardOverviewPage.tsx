import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Cpu, FileLock2, ListChecks, RefreshCw, ShieldAlert } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { useDevices } from '@/hooks/useDevices';
import { useTasks } from '@/hooks/useTasks';
import { useAuditChain } from '@/hooks/useAuditChain';
import { useDeviceStore } from '@/store/deviceStore';
import { formatRelativeTime } from '@/lib/formatters';

export function DashboardOverviewPage() {
  const { data: devices = [], isLoading: loadingDevices, refetch: refetchDevices } = useDevices();
  const { data: tasks = [], isLoading: loadingTasks, refetch: refetchTasks } = useTasks();
  const { data: auditEntries = [], refetch: refetchAudit } = useAuditChain({ limit: 15 });
  const liveEvents = useDeviceStore((s) => s.liveEvents);

  const metrics = useMemo(() => {
    const total = devices.length;
    const online = devices.filter((d) => d.status === 'online' || d.status === 'active').length;
    const pendingTasks = tasks.filter((t) => t.state === 'queued').length;
    const runningTasks = tasks.filter((t) => t.state === 'running' || t.state === 'leased').length;
    const failedTasks = tasks.filter((t) => t.state === 'failed' || t.state === 'expired').length;
    return { total, online, pendingTasks, runningTasks, failedTasks };
  }, [devices, tasks]);

  const capabilityBars = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of tasks) {
      const key = t.capability || 'unknown';
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const entries = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const maxVal = Math.max(1, ...entries.map(([, c]) => c));
    return entries.map(([cap, count]) => ({
      cap,
      count,
      pct: Math.round((count / maxVal) * 100),
    }));
  }, [tasks]);

  const handleRefreshAll = () => {
    void refetchDevices();
    void refetchTasks();
    void refetchAudit();
  };

  return (
    <div className="space-y-6 font-mono">
      <PageHeader
        title="COMMAND OVERVIEW"
        subtitle="Real-time endpoint readiness, task dispatch distribution, and telemetry stream"
        actions={
          <button
            type="button"
            onClick={handleRefreshAll}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#131B2A] hover:bg-[#1A253A] border border-[#1E293B] text-xs text-[#F1F5F9]"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>Sync Telemetry</span>
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-2">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>ENROLLED ENDPOINTS</span>
            <Cpu className="w-4 h-4 text-[#38BDF8]" />
          </div>
          <div className="text-2xl font-bold text-[#F1F5F9]">
            {loadingDevices ? '—' : `${metrics.online} / ${metrics.total}`}
          </div>
          <div className="text-[11px] text-[#22C55E]">Active heartbeat online</div>
        </div>

        <div className="p-4 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-2">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>ACTIVE & QUEUED TASKS</span>
            <ListChecks className="w-4 h-4 text-[#F59E0B]" />
          </div>
          <div className="text-2xl font-bold text-[#F1F5F9]">
            {loadingTasks ? '—' : metrics.pendingTasks + metrics.runningTasks}
          </div>
          <div className="text-[11px] text-[#94A3B8]">
            {metrics.runningTasks} running • {metrics.pendingTasks} queued
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-2">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>FAILED / TIMED OUT</span>
            <ShieldAlert className="w-4 h-4 text-[#F43F5E]" />
          </div>
          <div className="text-2xl font-bold text-[#F1F5F9]">
            {loadingTasks ? '—' : metrics.failedTasks}
          </div>
          <div className="text-[11px] text-[#94A3B8]">Requires operator review</div>
        </div>

        <div className="p-4 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-2">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>AUDIT CHAIN LOGS</span>
            <FileLock2 className="w-4 h-4 text-[#22C55E]" />
          </div>
          <div className="text-2xl font-bold text-[#F1F5F9]">{auditEntries.length}</div>
          <div className="text-[11px] text-[#38BDF8]">
            <Link to="/audit" className="hover:underline">
              Verify hash chain →
            </Link>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 p-5 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#F1F5F9]">
              Capability Dispatch Volume
            </h2>
            <span className="text-[11px] text-[#94A3B8]">{tasks.length} total tasks</span>
          </div>

          {capabilityBars.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#64748B]">
              No task executions recorded yet.
            </div>
          ) : (
            <div className="space-y-3">
              {capabilityBars.map((bar) => (
                <div key={bar.cap} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#F1F5F9] truncate">{bar.cap}</span>
                    <span className="text-[#38BDF8] font-semibold">{bar.count}</span>
                  </div>
                  <div className="h-2 rounded-full bg-[#0B0F17] overflow-hidden border border-[#1E293B]">
                    <div
                      className="h-full bg-[#38BDF8] transition-all duration-300"
                      style={{ width: `${bar.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 p-5 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#22C55E]" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#F1F5F9]">
                Live Telemetry & Audit Stream
              </h2>
            </div>
            <Link to="/devices" className="text-[11px] text-[#38BDF8] hover:underline">
              All endpoints →
            </Link>
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto pr-1 text-xs">
            {liveEvents.length === 0 && auditEntries.length === 0 && (
              <div className="py-10 text-center text-[#64748B]">
                Awaiting live stream frames or audit events...
              </div>
            )}

            {liveEvents.slice(0, 8).map((ev, idx) => (
              <div
                key={ev.id ?? `ev-${idx}`}
                className="p-2.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-[#38BDF8] font-semibold truncate">{ev.event_type}</div>
                  <div className="text-[11px] text-[#94A3B8] truncate">
                    {ev.summary || (ev.device_id ? `Device ${ev.device_id}` : 'Telemetry frame')}
                  </div>
                </div>
                <span className="text-[10px] text-[#64748B] shrink-0">
                  {ev.timestamp ? formatRelativeTime(ev.timestamp) : 'now'}
                </span>
              </div>
            ))}

            {liveEvents.length === 0 &&
              auditEntries.slice(0, 6).map((entry) => (
                <div
                  key={entry.seq}
                  className="p-2.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-[#22C55E] font-semibold truncate">
                      #{entry.seq} • {entry.action}
                    </div>
                    <div className="text-[11px] text-[#94A3B8] truncate">
                      Actor: {entry.actor}
                    </div>
                  </div>
                  <span className="text-[10px] text-[#64748B] shrink-0">
                    {entry.timestamp ? formatRelativeTime(entry.timestamp) : '—'}
                  </span>
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
