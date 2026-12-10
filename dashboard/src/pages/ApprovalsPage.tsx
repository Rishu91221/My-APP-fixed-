import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, X, RefreshCw, Plus } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Modal } from '@/components/layout/Modal';
import { enterpriseApi, type ApprovalRequest } from '@/services/enterpriseApi';
import { formatRelativeTime } from '@/lib/formatters';

export function ApprovalsPage() {
  const qc = useQueryClient();
  const { data: requests = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['approvals'],
    queryFn: () => enterpriseApi.listApprovals(),
  });

  const decide = useMutation({
    mutationFn: ({ id, approve, note }: { id: string; approve: boolean; note?: string }) =>
      enterpriseApi.decideApproval(id, approve, note),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['approvals'] }),
  });

  const create = useMutation({
    mutationFn: enterpriseApi.requestApproval,
    onSuccess: () => {
      setCreateOpen(false);
      void qc.invalidateQueries({ queryKey: ['approvals'] });
    },
  });

  const [createOpen, setCreateOpen] = useState(false);
  const [action, setAction] = useState('wipe');
  const [resource, setResource] = useState('');
  const [required, setRequired] = useState(1);

  return (
    <div className="space-y-5 font-mono">
      <PageHeader
        title="Approvals"
        subtitle="Dual-control requests for sensitive actions"
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refetch()}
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
              Request approval
            </button>
          </div>
        }
      />

      <div className="rounded-xl bg-[#131B2A] border border-[#1E293B] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#1E293B] bg-[#0B0F17]/70 text-[10px] uppercase text-[#94A3B8]">
              <th className="py-3 px-4">Action</th>
              <th className="py-3 px-4">Resource</th>
              <th className="py-3 px-4">Requested by</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">Expires</th>
              <th className="py-3 px-4 text-right">Decide</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E293B]">
            {isLoading && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-[#94A3B8]">
                  Loading approvals…
                </td>
              </tr>
            )}
            {isError && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-[#F43F5E]">
                  Failed to load.{' '}
                  <button type="button" className="underline" onClick={() => void refetch()}>
                    Retry
                  </button>
                </td>
              </tr>
            )}
            {!isLoading && !isError && requests.length === 0 && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-[#64748B]">
                  No pending approval requests.
                </td>
              </tr>
            )}
            {requests.map((r: ApprovalRequest) => (
              <tr key={r.id} className="hover:bg-[#0B0F17]/40">
                <td className="py-3 px-4 text-[#38BDF8] font-semibold">{r.action}</td>
                <td className="py-3 px-4 text-[#F1F5F9]">{r.resource}</td>
                <td className="py-3 px-4 text-[#94A3B8]">{r.requested_by}</td>
                <td className="py-3 px-4">
                  <span
                    className={
                      r.status === 'pending'
                        ? 'text-[#FBBF24]'
                        : r.status === 'approved'
                          ? 'text-[#34D399]'
                          : 'text-[#F43F5E]'
                    }
                  >
                    {r.status}
                  </span>
                  {r.required_approvals > 1 && (
                    <span className="ml-2 text-[10px] text-[#64748B]">
                      need {r.required_approvals}
                    </span>
                  )}
                </td>
                <td className="py-3 px-4 text-[#94A3B8]">
                  {r.expires_at ? formatRelativeTime(r.expires_at) : '—'}
                </td>
                <td className="py-3 px-4 text-right space-x-2">
                  {r.status === 'pending' ? (
                    <>
                      <button
                        type="button"
                        disabled={decide.isPending}
                        onClick={() => decide.mutate({ id: r.id, approve: true })}
                        className="inline-flex items-center gap-1 text-[11px] text-[#34D399]"
                      >
                        <Check className="w-3 h-3" /> Approve
                      </button>
                      <button
                        type="button"
                        disabled={decide.isPending}
                        onClick={() => decide.mutate({ id: r.id, approve: false })}
                        className="inline-flex items-center gap-1 text-[11px] text-[#F43F5E]"
                      >
                        <X className="w-3 h-3" /> Reject
                      </button>
                    </>
                  ) : (
                    <span className="text-[#64748B]">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Request approval">
        <form
          className="space-y-3 text-xs"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate({
              action: action.trim(),
              resource: resource.trim() || 'unspecified',
              required_approvals: required,
              ttl_minutes: 60,
            });
          }}
        >
          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">ACTION</label>
            <input
              value={action}
              onChange={(e) => setAction(e.target.value)}
              required
              className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">RESOURCE</label>
            <input
              value={resource}
              onChange={(e) => setResource(e.target.value)}
              placeholder="device id, policy name, …"
              className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">REQUIRED APPROVALS</label>
            <input
              type="number"
              min={1}
              max={5}
              value={required}
              onChange={(e) => setRequired(Number(e.target.value) || 1)}
              className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
            />
          </div>
          <button
            type="submit"
            disabled={create.isPending}
            className="px-4 py-2 rounded bg-[#38BDF8] text-[#0B0F17] font-bold"
          >
            {create.isPending ? 'Submitting…' : 'Submit request'}
          </button>
        </form>
      </Modal>
    </div>
  );
}
