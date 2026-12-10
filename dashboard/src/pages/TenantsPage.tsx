import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Plus, RefreshCw } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Modal } from '@/components/layout/Modal';
import { enterpriseApi, type Tenant } from '@/services/enterpriseApi';

export function TenantsPage() {
  const qc = useQueryClient();
  const { data: tenants = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['tenants'],
    queryFn: () => enterpriseApi.listTenants(),
  });

  const create = useMutation({
    mutationFn: enterpriseApi.createTenant,
    onSuccess: () => {
      setCreateOpen(false);
      void qc.invalidateQueries({ queryKey: ['tenants'] });
    },
  });

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');

  return (
    <div className="space-y-5 font-mono">
      <PageHeader
        title="Tenants"
        subtitle="Organizations and membership boundaries"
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
              New tenant
            </button>
          </div>
        }
      />

      <div className="rounded-xl bg-[#131B2A] border border-[#1E293B] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#1E293B] bg-[#0B0F17]/70 text-[10px] uppercase text-[#94A3B8]">
              <th className="py-3 px-4">Name</th>
              <th className="py-3 px-4">ID / slug</th>
              <th className="py-3 px-4">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E293B]">
            {isLoading && (
              <tr>
                <td colSpan={3} className="py-10 text-center text-[#94A3B8]">
                  Loading tenants…
                </td>
              </tr>
            )}
            {isError && (
              <tr>
                <td colSpan={3} className="py-10 text-center text-[#F43F5E]">
                  Failed to load.{' '}
                  <button type="button" className="underline" onClick={() => void refetch()}>
                    Retry
                  </button>
                </td>
              </tr>
            )}
            {!isLoading && !isError && tenants.length === 0 && (
              <tr>
                <td colSpan={3} className="py-10 text-center text-[#64748B]">
                  No tenants yet.
                </td>
              </tr>
            )}
            {(tenants as Tenant[]).map((t) => (
              <tr key={String(t.id)} className="hover:bg-[#0B0F17]/40">
                <td className="py-3 px-4 text-[#F1F5F9] flex items-center gap-2">
                  <Building2 className="w-3.5 h-3.5 text-[#38BDF8]" />
                  {t.name || '—'}
                </td>
                <td className="py-3 px-4 text-[#94A3B8] font-mono text-[11px]">
                  {t.slug || String(t.id)}
                </td>
                <td className="py-3 px-4 text-[#94A3B8]">{t.created_at || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create tenant">
        <form
          className="space-y-3 text-xs"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate({ name: name.trim(), slug: slug.trim() || undefined });
          }}
        >
          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">NAME</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">SLUG (optional)</label>
            <input
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
            />
          </div>
          <button
            type="submit"
            disabled={create.isPending}
            className="px-4 py-2 rounded bg-[#38BDF8] text-[#0B0F17] font-bold"
          >
            {create.isPending ? 'Creating…' : 'Create'}
          </button>
        </form>
      </Modal>
    </div>
  );
}
