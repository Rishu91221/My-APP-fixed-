import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Archive, RefreshCw } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { lootApi } from '@/services/lootApi';
import { formatRelativeTime } from '@/lib/formatters';

type LootItem = {
  id: string;
  device_id?: string;
  kind?: string;
  size_bytes?: number;
  review_state?: string;
  filename?: string | null;
  mime_type?: string | null;
  created_at?: string;
  [key: string]: unknown;
};

const STATES = ['ALL', 'pending', 'stored', 'reviewed', 'failed', 'expired', 'deleted'] as const;

export function ArtifactsPage() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['artifacts-loot'],
    queryFn: async () => {
      // Reuse loot list endpoint as the artifact store surface
      const res = await lootApi.list();
      return (Array.isArray(res) ? res : (res as { items?: LootItem[] })?.items ?? []) as LootItem[];
    },
  });

  const [stateFilter, setStateFilter] = useState<(typeof STATES)[number]>('ALL');
  const [search, setSearch] = useState('');

  const items = useMemo(() => {
    const list = data ?? [];
    return list.filter((item) => {
      const st = (item.review_state || 'stored').toLowerCase();
      if (stateFilter !== 'ALL' && st !== stateFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${item.id} ${item.device_id} ${item.kind} ${item.filename} ${item.mime_type}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, stateFilter, search]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const item of data ?? []) {
      const st = (item.review_state || 'stored').toLowerCase();
      c[st] = (c[st] || 0) + 1;
    }
    return c;
  }, [data]);

  return (
    <div className="space-y-5 font-mono">
      <PageHeader
        title="Artifacts"
        subtitle="Pending, stored, failed, expired, and deleted capture lifecycle"
        actions={
          <button
            type="button"
            onClick={() => void refetch()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#131B2A] border border-[#1E293B] text-xs text-[#F1F5F9]"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#38BDF8]" />
            Refresh
          </button>
        }
      />

      <div className="flex flex-wrap gap-2 text-[11px]">
        {Object.entries(counts).map(([k, v]) => (
          <span
            key={k}
            className="px-2.5 py-1 rounded-full bg-[#0B0F17] border border-[#1E293B] text-[#94A3B8]"
          >
            {k}: <span className="text-[#F1F5F9] font-semibold">{v}</span>
          </span>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3 p-3.5 rounded-xl bg-[#131B2A] border border-[#1E293B] text-xs">
        <select
          value={stateFilter}
          onChange={(e) => setStateFilter(e.target.value as (typeof STATES)[number])}
          className="px-3 py-1.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
        >
          {STATES.map((s) => (
            <option key={s} value={s}>
              {s === 'ALL' ? 'All states' : s}
            </option>
          ))}
        </select>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by kind, device, filename…"
          className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
        />
      </div>

      <div className="rounded-xl bg-[#131B2A] border border-[#1E293B] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#1E293B] bg-[#0B0F17]/70 text-[10px] uppercase text-[#94A3B8]">
              <th className="py-3 px-4">Artifact</th>
              <th className="py-3 px-4">Kind</th>
              <th className="py-3 px-4">State</th>
              <th className="py-3 px-4">Size</th>
              <th className="py-3 px-4">Device</th>
              <th className="py-3 px-4">When</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E293B]">
            {isLoading && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-[#94A3B8]">
                  Loading artifacts…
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
            {!isLoading && !isError && items.length === 0 && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-[#64748B]">
                  No artifacts match.
                </td>
              </tr>
            )}
            {items.map((item) => (
              <tr key={item.id} className="hover:bg-[#0B0F17]/40">
                <td className="py-3 px-4 text-[#F1F5F9] flex items-center gap-2">
                  <Archive className="w-3.5 h-3.5 text-[#38BDF8]" />
                  <span className="truncate max-w-[160px]">
                    {item.filename || String(item.id).slice(0, 8)}
                  </span>
                </td>
                <td className="py-3 px-4 text-[#94A3B8]">{item.kind || '—'}</td>
                <td className="py-3 px-4">
                  <span
                    className={
                      (item.review_state || 'stored') === 'failed'
                        ? 'text-[#F43F5E]'
                        : (item.review_state || 'stored') === 'pending'
                          ? 'text-[#FBBF24]'
                          : 'text-[#34D399]'
                    }
                  >
                    {item.review_state || 'stored'}
                  </span>
                </td>
                <td className="py-3 px-4 text-[#94A3B8]">
                  {typeof item.size_bytes === 'number'
                    ? `${Math.round(item.size_bytes / 1024)} KB`
                    : '—'}
                </td>
                <td className="py-3 px-4 text-[#94A3B8] font-mono text-[11px]">
                  {item.device_id ? String(item.device_id).slice(0, 8) : '—'}
                </td>
                <td className="py-3 px-4 text-[#94A3B8]">
                  {item.created_at ? formatRelativeTime(String(item.created_at)) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
