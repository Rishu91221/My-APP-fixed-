import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RefreshCw, Shield } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Modal } from '@/components/layout/Modal';
import { enterpriseApi } from '@/services/enterpriseApi';
import { useDevices } from '@/hooks/useDevices';

export function MdmPoliciesPage() {
  const qc = useQueryClient();
  const { data: devices = [] } = useDevices();
  const { data: incidents, refetch: refetchIncidents, isLoading: incidentsLoading } = useQuery({
    queryKey: ['mdm-incidents'],
    queryFn: () => enterpriseApi.listIncidents(),
  });

  const create = useMutation({
    mutationFn: enterpriseApi.createPolicy,
    onSuccess: () => {
      setCreateOpen(false);
      void qc.invalidateQueries({ queryKey: ['mdm-incidents'] });
    },
  });

  const assign = useMutation({
    mutationFn: ({ policyId, deviceId }: { policyId: string; deviceId: string }) =>
      enterpriseApi.assignPolicy(policyId, deviceId),
  });

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('baseline');
  const [policyType, setPolicyType] = useState('device_restrictions');
  const [bodyText, setBodyText] = useState('{"camera_disabled": false, "screenshot_disabled": false}');
  const [policyId, setPolicyId] = useState('');
  const [deviceId, setDeviceId] = useState('');
  const [lookupName, setLookupName] = useState('baseline');
  const [activePolicy, setActivePolicy] = useState<Record<string, unknown> | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const handleLookup = async () => {
    setLookupError(null);
    try {
      const data = (await enterpriseApi.getActivePolicy(lookupName.trim())) as Record<string, unknown>;
      setActivePolicy(data);
      if (typeof data?.id === 'string') setPolicyId(data.id);
    } catch (e) {
      setActivePolicy(null);
      setLookupError(e instanceof Error ? e.message : 'Lookup failed');
    }
  };

  return (
    <div className="space-y-5 font-mono">
      <PageHeader
        title="MDM Policies"
        subtitle="Create, look up, assign, and review compliance incidents"
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refetchIncidents()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#131B2A] border border-[#1E293B] text-xs text-[#F1F5F9]"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#38BDF8]" />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#38BDF8] text-[#0B0F17] font-bold text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              New policy
            </button>
          </div>
        }
      />

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl bg-[#131B2A] border border-[#1E293B] p-4 space-y-3">
          <h3 className="text-xs font-bold text-[#38BDF8] flex items-center gap-2">
            <Shield className="w-4 h-4" /> Active policy lookup
          </h3>
          <div className="flex gap-2">
            <input
              value={lookupName}
              onChange={(e) => setLookupName(e.target.value)}
              className="flex-1 px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-xs text-[#F1F5F9]"
              placeholder="policy name"
            />
            <button
              type="button"
              onClick={() => void handleLookup()}
              className="px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-xs text-[#F1F5F9]"
            >
              Lookup
            </button>
          </div>
          {lookupError && <p className="text-[11px] text-[#F43F5E]">{lookupError}</p>}
          {activePolicy && (
            <pre className="text-[10px] text-[#94A3B8] overflow-auto max-h-48 p-2 rounded bg-[#0B0F17] border border-[#1E293B]">
              {JSON.stringify(activePolicy, null, 2)}
            </pre>
          )}
        </section>

        <section className="rounded-xl bg-[#131B2A] border border-[#1E293B] p-4 space-y-3">
          <h3 className="text-xs font-bold text-[#38BDF8]">Assign policy to device</h3>
          <input
            value={policyId}
            onChange={(e) => setPolicyId(e.target.value)}
            placeholder="Policy ID (UUID)"
            className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-xs text-[#F1F5F9]"
          />
          <select
            value={deviceId}
            onChange={(e) => setDeviceId(e.target.value)}
            className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-xs text-[#F1F5F9]"
          >
            <option value="">Select device…</option>
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label || d.id}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!policyId || !deviceId || assign.isPending}
            onClick={() => assign.mutate({ policyId, deviceId })}
            className="px-4 py-2 rounded bg-[#38BDF8] text-[#0B0F17] font-bold text-xs disabled:opacity-40"
          >
            {assign.isPending ? 'Assigning…' : 'Assign'}
          </button>
          {assign.isSuccess && (
            <p className="text-[11px] text-[#34D399]">Assignment queued.</p>
          )}
          {assign.isError && (
            <p className="text-[11px] text-[#F43F5E]">
              {(assign.error as Error)?.message || 'Assign failed'}
            </p>
          )}
        </section>
      </div>

      <section className="rounded-xl bg-[#131B2A] border border-[#1E293B] p-4">
        <h3 className="text-xs font-bold text-[#38BDF8] mb-3">Compliance incidents</h3>
        {incidentsLoading && <p className="text-xs text-[#94A3B8]">Loading…</p>}
        <pre className="text-[10px] text-[#94A3B8] overflow-auto max-h-64 p-2 rounded bg-[#0B0F17] border border-[#1E293B]">
          {JSON.stringify(incidents ?? { note: 'No incidents payload' }, null, 2)}
        </pre>
      </section>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create MDM policy">
        <form
          className="space-y-3 text-xs"
          onSubmit={(e) => {
            e.preventDefault();
            let body: Record<string, unknown> = {};
            try {
              body = JSON.parse(bodyText) as Record<string, unknown>;
            } catch {
              body = { raw: bodyText };
            }
            create.mutate({ name: name.trim(), policy_type: policyType.trim(), body });
          }}
        >
          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">NAME</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">TYPE</label>
            <input
              value={policyType}
              onChange={(e) => setPolicyType(e.target.value)}
              required
              className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">BODY (JSON)</label>
            <textarea
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              rows={6}
              className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9] font-mono"
            />
          </div>
          <button
            type="submit"
            disabled={create.isPending}
            className="px-4 py-2 rounded bg-[#38BDF8] text-[#0B0F17] font-bold"
          >
            {create.isPending ? 'Creating…' : 'Create policy'}
          </button>
        </form>
      </Modal>
    </div>
  );
}
