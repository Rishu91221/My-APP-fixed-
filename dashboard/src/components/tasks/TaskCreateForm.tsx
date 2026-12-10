import React, { useState } from 'react';
import { Send } from 'lucide-react';
import { useCreateTask } from '@/hooks/useTasks';
import { useDevices } from '@/hooks/useDevices';
import {
  CAPABILITY_ALLOWLIST,
  isDestructiveCapability,
} from '@/types/task';
import { TypeToConfirm } from '@/components/common/TypeToConfirm';
import { clientAudit } from '@/lib/clientAudit';

export interface TaskCreateFormProps {
  defaultDeviceId?: string;
  onCreated?: () => void;
}

export function TaskCreateForm({ defaultDeviceId, onCreated }: TaskCreateFormProps) {
  const { data: devices = [] } = useDevices();
  const createTask = useCreateTask();

  const [deviceId, setDeviceId] = useState(defaultDeviceId ?? '');
  const [capability, setCapability] = useState('device_info');
  const [priority, setPriority] = useState(5);
  const [payloadText, setPayloadText] = useState('{}');
  const [mfaCode, setMfaCode] = useState('');
  const [typedOk, setTypedOk] = useState(true);

  const resolvedDeviceId = deviceId || defaultDeviceId || devices[0]?.id || '';
  const needsMfa = isDestructiveCapability(capability);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvedDeviceId || !capability.trim()) return;
    if (needsMfa && (!mfaCode.trim() || !typedOk)) return;
    if (needsMfa && !typedOk) return;
    clientAudit('task.create', resolvedDeviceId, { capability });

    let parsedPayload: Record<string, unknown> = {};
    try {
      parsedPayload = payloadText.trim()
        ? (JSON.parse(payloadText) as Record<string, unknown>)
        : {};
    } catch {
      parsedPayload = { raw: payloadText };
    }

    await createTask.mutateAsync({
      device_id: resolvedDeviceId,
      capability: capability.trim(),
      priority,
      payload: parsedPayload,
      ...(needsMfa ? { mfa_code: mfaCode.trim() } : {}),
    });

    setMfaCode('');
    onCreated?.();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 font-mono text-xs">
      {!defaultDeviceId && (
        <div>
          <label className="block text-[11px] text-[#94A3B8] mb-1">TARGET ENDPOINT</label>
          <select
            required
            value={resolvedDeviceId}
            onChange={(e) => setDeviceId(e.target.value)}
            className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
          >
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label || d.id}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-2">
          <label className="block text-[11px] text-[#94A3B8] mb-1">CAPABILITY</label>
          {/* Fed by the allowlist so an operator cannot pick a capability the device does not run. */}
          <select
            required
            value={capability}
            onChange={(e) => { const v = e.target.value; setCapability(v); setTypedOk(!isDestructiveCapability(v)); }}
            className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] focus:border-[#38BDF8] focus:outline-none text-[#F1F5F9]"
          >
            {CAPABILITY_ALLOWLIST.map((c) => (
              <option key={c} value={c}>
                {c}
                {isDestructiveCapability(c) ? ' (destructive)' : ''}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-[#94A3B8] mb-1">PRIORITY (1–10)</label>
          <input
            type="number"
            min={1}
            max={10}
            value={priority}
            onChange={(e) => setPriority(Number(e.target.value) || 5)}
            className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
          />
        </div>
      </div>

      <div>
        <label className="block text-[11px] text-[#94A3B8] mb-1">ARGUMENTS (JSON)</label>
        <textarea
          rows={3}
          value={payloadText}
          onChange={(e) => setPayloadText(e.target.value)}
          className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] focus:border-[#38BDF8] focus:outline-none text-[#F1F5F9]"
        />
      </div>

      {needsMfa && (
        <div>
          <label className="block text-[11px] text-[#F59E0B] mb-1">
            MFA CODE (required for destructive capability)
          </label>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            minLength={6}
            maxLength={8}
            placeholder="6-digit TOTP"
            value={mfaCode}
            onChange={(e) => setMfaCode(e.target.value.replace(/\s/g, ''))}
            className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#F59E0B]/60 focus:border-[#F59E0B] focus:outline-none text-[#F1F5F9]"
          />
          <p className="mt-1 text-[10px] text-[#94A3B8]">
            Backend rejects wipe / self_destruct / shell / root_shell without a fresh TOTP.
          </p>
        </div>
      )}

      {needsMfa && (
        <TypeToConfirm
          phrase="DESTRUCT"
          label="Type DESTRUCT to confirm destructive command"
          onValidChange={setTypedOk}
        />
      )}

      <button
        type="submit"
        disabled={
          createTask.isPending ||
          !resolvedDeviceId ||
          (needsMfa && (!mfaCode.trim() || !typedOk))
        }
        className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#38BDF8] hover:bg-[#38BDF8]/90 disabled:opacity-50 text-[#0B0F17] font-bold"
      >
        <Send className="w-3.5 h-3.5" />
        <span>{createTask.isPending ? 'Dispatching...' : 'Dispatch Task'}</span>
      </button>
    </form>
  );
}
