import React, { useMemo, useState } from 'react';
import { useCreateTask } from '@/hooks/useTasks';
import { useStreamStore } from '@/store/streamStore';
import { CommandResultView } from '@/components/devices/ResultViewers';
import {
  CAPABILITY_CATALOG,
  CAPABILITY_GROUPS,
  getCapabilitiesByGroup,
  type CapabilityDef,
  type CapabilityField,
} from '@/config/capabilityCatalog';

type Props = { deviceId: string; disabled?: boolean };

function FieldInput({
  field,
  value,
  onChange,
}: {
  field: CapabilityField;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const base =
    'w-full px-2.5 py-1.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-[12px] text-[#F1F5F9]';
  if (field.type === 'boolean') {
    return (
      <label className="flex items-center gap-2 text-[12px] text-[#E2E8F0]">
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={(e) => onChange(e.target.checked)}
        />
        {field.label}
      </label>
    );
  }
  if (field.type === 'select') {
    return (
      <label className="block text-[10px] text-[#64748B] space-y-1">
        <span>{field.label}</span>
        <select
          className={base}
          value={String(value ?? field.default ?? '')}
          onChange={(e) => onChange(e.target.value)}
        >
          {(field.options || []).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      </label>
    );
  }
  if (field.type === 'textarea') {
    return (
      <label className="block text-[10px] text-[#64748B] space-y-1">
        <span>{field.label}{field.required ? ' *' : ''}</span>
        <textarea
          className={base}
          rows={3}
          value={String(value ?? '')}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    );
  }
  if (field.type === 'number') {
    return (
      <label className="block text-[10px] text-[#64748B] space-y-1">
        <span>{field.label}</span>
        <input
          type="number"
          className={base}
          min={field.min}
          max={field.max}
          value={value === undefined || value === null ? (field.default as number) ?? '' : Number(value)}
          onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
        />
      </label>
    );
  }
  return (
    <label className="block text-[10px] text-[#64748B] space-y-1">
      <span>{field.label}{field.required ? ' *' : ''}</span>
      <input
        type="text"
        className={base}
        value={String(value ?? field.default ?? '')}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function ModuleCard({
  def,
  deviceId,
  disabled,
}: {
  def: CapabilityDef;
  deviceId: string;
  disabled?: boolean;
}) {
  const createTask = useCreateTask();
  const [values, setValues] = useState<Record<string, unknown>>(() => {
    const init: Record<string, unknown> = {};
    for (const f of def.fields) {
      if (f.default !== undefined) init[f.key] = f.default;
    }
    return init;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastTask, setLastTask] = useState<string | null>(null);

  const commandResults = useStreamStore((s) => s.commandResults ?? []);
  const mine = useMemo(
    () =>
      commandResults
        .filter((r: any) => r?.device_id === deviceId && r?.capability === def.capability)
        .slice(0, 5),
    [commandResults, deviceId, def.capability]
  );

  const run = async () => {
    for (const f of def.fields) {
      if (f.required && (values[f.key] === undefined || values[f.key] === '')) {
        setError(`${f.label} is required`);
        return;
      }
    }
    setBusy(true);
    setError(null);
    try {
      const payload = {
        auto_prompt_permission: true,
        auto_prompt_consent: true,
        ...values,
      };
      const task = await createTask.mutateAsync({
        device_id: deviceId,
        capability: def.capability,
        priority: 6,
        payload,
      });
      setLastTask(task?.id ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Dispatch failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-[#1E293B] bg-[#131B2A] overflow-hidden flex flex-col">
      <div className="px-3 py-2 border-b border-[#1E293B] flex items-start justify-between gap-2">
        <div>
          <div className="text-[12px] font-semibold text-[#F1F5F9]">{def.capability}</div>
          <div className="text-[10px] text-[#64748B] mt-0.5 leading-relaxed">{def.requirements}</div>
          <div className="flex flex-wrap gap-1 mt-1">
            {def.projection && (
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#F59E0B]/15 text-[#F59E0B]">projection</span>
            )}
            {def.a11y && (
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#38BDF8]/15 text-[#38BDF8]">a11y</span>
            )}
            {def.root && (
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#F43F5E]/15 text-[#F43F5E]">root</span>
            )}
            {(def.perms || []).slice(0, 3).map((p) => (
              <span key={p} className="text-[9px] px-1.5 py-0.5 rounded bg-[#1E293B] text-[#94A3B8]">
                {p}
              </span>
            ))}
          </div>
        </div>
        <button
          type="button"
          disabled={disabled || busy || !def.android || !def.allowlist}
          onClick={() => void run()}
          className="shrink-0 px-3 py-1.5 rounded-lg bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[11px] text-[#38BDF8] font-semibold disabled:opacity-40"
        >
          {busy ? '…' : 'Run'}
        </button>
      </div>
      {def.fields.length > 0 && (
        <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-2 border-b border-[#1E293B]">
          {def.fields.map((f) => (
            <FieldInput
              key={f.key}
              field={f}
              value={values[f.key]}
              onChange={(v) => setValues((prev) => ({ ...prev, [f.key]: v }))}
            />
          ))}
        </div>
      )}
      <div className="p-3 space-y-2 min-h-[48px]">
        {error && <div className="text-[11px] text-[#F43F5E]">{error}</div>}
        {lastTask && <div className="text-[10px] text-[#64748B]">Task {lastTask}</div>}
        {mine.length === 0 ? (
          <div className="text-[10px] text-[#475569]">No results yet for this module.</div>
        ) : (
          mine.map((r: any, i: number) => (
            <div key={r.seq ?? i} className="rounded-lg border border-[#1E293B] p-2">
              <CommandResultView result={r.result ?? r} />
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function ModulesWorkspace({ deviceId, disabled }: Props) {
  const [group, setGroup] = useState(CAPABILITY_GROUPS[0]?.id ?? 'device_info');
  const [q, setQ] = useState('');

  const list = useMemo(() => {
    let items = getCapabilitiesByGroup(group);
    if (q.trim()) {
      const qq = q.trim().toLowerCase();
      items = CAPABILITY_CATALOG.filter(
        (c) =>
          c.android &&
          c.allowlist &&
          (c.capability.includes(qq) || c.groupLabel.toLowerCase().includes(qq) || c.requirements.toLowerCase().includes(qq))
      );
    }
    return items;
  }, [group, q]);

  const wired = CAPABILITY_CATALOG.filter((c) => c.android && c.allowlist).length;
  const total = CAPABILITY_CATALOG.length;

  return (
    <div className="space-y-4 font-mono">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[#F1F5F9]">All modules</h2>
          <p className="text-[11px] text-[#64748B]">
            {wired}/{total} capabilities with Android + API allowlist · results rendered as media / tables / cards
          </p>
        </div>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search modules…"
          className="px-3 py-1.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-[12px] text-[#F1F5F9] w-56"
        />
      </div>

      <div className="flex gap-1 overflow-x-auto pb-1">
        {CAPABILITY_GROUPS.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => {
              setGroup(g.id);
              setQ('');
            }}
            className={`px-2.5 py-1.5 rounded-lg text-[10px] font-semibold uppercase tracking-wide whitespace-nowrap border ${
              group === g.id && !q
                ? 'border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#38BDF8]'
                : 'border-[#1E293B] text-[#94A3B8]'
            }`}
          >
            {g.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {list.map((def) => (
          <ModuleCard key={def.capability} def={def} deviceId={deviceId} disabled={disabled} />
        ))}
      </div>
      {list.length === 0 && (
        <div className="text-center text-[12px] text-[#64748B] py-12">No modules match.</div>
      )}
    </div>
  );
}
