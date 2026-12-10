import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { RefreshCw, Server } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { enterpriseApi } from '@/services/enterpriseApi';

export function EmmPage() {
  const [orgId, setOrgId] = useState('');
  const [enterpriseId, setEnterpriseId] = useState('');
  const [status, setStatus] = useState<unknown>(null);
  const [plan, setPlan] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);

  const config = useMutation({
    mutationFn: () =>
      enterpriseApi.emmConfig({ org_id: orgId.trim(), enterprise_id: enterpriseId.trim() }),
  });

  const loadStatus = async () => {
    setError(null);
    try {
      const data = await enterpriseApi.emmStatus(orgId.trim());
      setStatus(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Status failed');
    }
  };

  const loadPlan = async () => {
    setError(null);
    try {
      const data = await enterpriseApi.emmEnrollmentPlan(orgId.trim());
      setPlan(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Plan failed');
    }
  };

  return (
    <div className="space-y-5 font-mono">
      <PageHeader
        title="EMM"
        subtitle="Android Enterprise / managed Google Play configuration"
        actions={
          <button
            type="button"
            disabled={!orgId.trim()}
            onClick={() => void loadStatus()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#131B2A] border border-[#1E293B] text-xs text-[#F1F5F9] disabled:opacity-40"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#38BDF8]" />
            Refresh status
          </button>
        }
      />

      <section className="rounded-xl bg-[#131B2A] border border-[#1E293B] p-4 space-y-3 max-w-xl">
        <h3 className="text-xs font-bold text-[#38BDF8] flex items-center gap-2">
          <Server className="w-4 h-4" /> Provider configuration
        </h3>
        <div>
          <label className="block text-[11px] text-[#94A3B8] mb-1">ORG ID</label>
          <input
            value={orgId}
            onChange={(e) => setOrgId(e.target.value)}
            placeholder="UUID of tenant / organization"
            className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-xs text-[#F1F5F9]"
          />
        </div>
        <div>
          <label className="block text-[11px] text-[#94A3B8] mb-1">ENTERPRISE ID</label>
          <input
            value={enterpriseId}
            onChange={(e) => setEnterpriseId(e.target.value)}
            placeholder="Android Enterprise enterprise ID"
            className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-xs text-[#F1F5F9]"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!orgId.trim() || !enterpriseId.trim() || config.isPending}
            onClick={() => config.mutate()}
            className="px-4 py-2 rounded bg-[#38BDF8] text-[#0B0F17] font-bold text-xs disabled:opacity-40"
          >
            {config.isPending ? 'Saving…' : 'Save config'}
          </button>
          <button
            type="button"
            disabled={!orgId.trim()}
            onClick={() => void loadPlan()}
            className="px-4 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-xs text-[#F1F5F9] disabled:opacity-40"
          >
            Enrollment plan
          </button>
        </div>
        {error && <p className="text-[11px] text-[#F43F5E]">{error}</p>}
        {config.isSuccess && <p className="text-[11px] text-[#34D399]">Config saved.</p>}
      </section>

      {status != null && (
        <section className="rounded-xl bg-[#131B2A] border border-[#1E293B] p-4">
          <h3 className="text-xs font-bold text-[#38BDF8] mb-2">Status</h3>
          <pre className="text-[10px] text-[#94A3B8] overflow-auto max-h-64 p-2 rounded bg-[#0B0F17] border border-[#1E293B]">
            {JSON.stringify(status, null, 2)}
          </pre>
        </section>
      )}

      {plan != null && (
        <section className="rounded-xl bg-[#131B2A] border border-[#1E293B] p-4">
          <h3 className="text-xs font-bold text-[#38BDF8] mb-2">Enrollment plan</h3>
          <pre className="text-[10px] text-[#94A3B8] overflow-auto max-h-64 p-2 rounded bg-[#0B0F17] border border-[#1E293B]">
            {JSON.stringify(plan, null, 2)}
          </pre>
        </section>
      )}
    </div>
  );
}
