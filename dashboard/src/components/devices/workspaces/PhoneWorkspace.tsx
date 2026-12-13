import React, { useMemo, useState } from 'react';
import { Phone, MessageSquare, BookUser } from 'lucide-react';
import { useCreateTask } from '@/hooks/useTasks';
import { useStreamStore } from '@/store/streamStore';
import { CommandResultView } from '@/components/devices/ResultViewers';
import { WorkspaceCard } from './DeviceWorkspaceShell';

type Props = { deviceId: string; disabled?: boolean };

export function PhoneWorkspace({ deviceId, disabled }: Props) {
  const createTask = useCreateTask();
  const [number, setNumber] = useState('');
  const [smsTo, setSmsTo] = useState('');
  const [smsBody, setSmsBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const commandResults = useStreamStore((s) => s.commandResults ?? []);
  const phoneResults = useMemo(
    () =>
      commandResults
        .filter(
          (r: any) =>
            r?.device_id === deviceId &&
            ['call', 'sms_send', 'sms_list', 'call_log', 'contacts'].includes(String(r?.capability || ''))
        )
        .slice(0, 15),
    [commandResults, deviceId]
  );

  const run = async (capability: string, payload: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await createTask.mutateAsync({
        device_id: deviceId,
        capability,
        priority: 7,
        payload: { auto_prompt_permission: true, ...payload },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Command failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 font-mono">
      <WorkspaceCard
        title="Place call"
        subtitle="Requests CALL_PHONE on device if needed; falls back to dialer"
        actions={
          <button
            type="button"
            disabled={disabled || busy || !number.trim()}
            onClick={() => void run('call', { number: number.trim() })}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#22C55E]/15 border border-[#22C55E]/40 text-[11px] text-[#22C55E] font-semibold disabled:opacity-40"
          >
            <Phone className="w-3.5 h-3.5" />
            Call
          </button>
        }
      >
        <input
          value={number}
          onChange={(e) => setNumber(e.target.value)}
          placeholder="+1234567890"
          className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-sm text-[#F1F5F9]"
        />
      </WorkspaceCard>

      <WorkspaceCard
        title="Send SMS"
        subtitle="Requests SEND_SMS on device if needed"
        actions={
          <button
            type="button"
            disabled={disabled || busy || !smsTo.trim() || !smsBody.trim()}
            onClick={() => void run('sms_send', { address: smsTo.trim(), body: smsBody })}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[11px] text-[#38BDF8] font-semibold disabled:opacity-40"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Send
          </button>
        }
      >
        <div className="space-y-2">
          <input
            value={smsTo}
            onChange={(e) => setSmsTo(e.target.value)}
            placeholder="Recipient number"
            className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-sm text-[#F1F5F9]"
          />
          <textarea
            value={smsBody}
            onChange={(e) => setSmsBody(e.target.value)}
            placeholder="Message body"
            rows={3}
            className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-sm text-[#F1F5F9]"
          />
        </div>
      </WorkspaceCard>

      <WorkspaceCard
        title="Read data"
        subtitle="SMS inbox, call log, contacts — will prompt for READ_* permissions"
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => void run('sms_list', { box: 'inbox', limit: 50 })}
              className="px-3 py-1.5 rounded-lg border border-[#1E293B] text-[11px] text-[#F1F5F9] disabled:opacity-40"
            >
              SMS list
            </button>
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => void run('call_log', { limit: 50 })}
              className="px-3 py-1.5 rounded-lg border border-[#1E293B] text-[11px] text-[#F1F5F9] disabled:opacity-40"
            >
              Call log
            </button>
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => void run('contacts', { limit: 200 })}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#1E293B] text-[11px] text-[#F1F5F9] disabled:opacity-40"
            >
              <BookUser className="w-3.5 h-3.5" />
              Contacts
            </button>
          </div>
        }
      >
        {error && (
          <div className="mb-3 text-[11px] text-[#F43F5E] border border-[#F43F5E]/30 rounded-lg p-2">{error}</div>
        )}
        <div className="space-y-3">
          {phoneResults.length === 0 ? (
            <div className="text-[11px] text-[#64748B] py-6 text-center">
              Results appear here after a command. If the phone shows a permission dialog, approve it and retry.
            </div>
          ) : (
            phoneResults.map((r: any, i: number) => (
              <div key={r.seq ?? i} className="rounded-lg border border-[#1E293B] overflow-hidden">
                <div className="px-2 py-1 text-[10px] text-[#64748B] flex justify-between">
                  <span>{r.capability}</span>
                  <span>{r.timestamp ? new Date(r.timestamp).toLocaleTimeString() : ''}</span>
                </div>
                <div className="p-2">
                  <CommandResultView result={r.result ?? r} />
                </div>
              </div>
            ))
          )}
        </div>
      </WorkspaceCard>
    </div>
  );
}
