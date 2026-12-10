import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Plus, RefreshCw } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Modal } from '@/components/layout/Modal';
import { enterpriseApi, type Geofence } from '@/services/enterpriseApi';
import { useDevices } from '@/hooks/useDevices';

export function GeofencePage() {
  const qc = useQueryClient();
  const { data: devices = [] } = useDevices();
  const { data: fences = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['geofences'],
    queryFn: () => enterpriseApi.listGeofences(),
  });

  const create = useMutation({
    mutationFn: enterpriseApi.createGeofence,
    onSuccess: () => {
      setCreateOpen(false);
      void qc.invalidateQueries({ queryKey: ['geofences'] });
    },
  });

  const bind = useMutation({
    mutationFn: ({ fenceId, deviceId }: { fenceId: string; deviceId: string }) =>
      enterpriseApi.bindGeofence(fenceId, deviceId),
  });

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [lat, setLat] = useState('37.7749');
  const [lon, setLon] = useState('-122.4194');
  const [radius, setRadius] = useState('500');
  const [onExit, setOnExit] = useState('alert');
  const [bindFence, setBindFence] = useState('');
  const [bindDevice, setBindDevice] = useState('');

  return (
    <div className="space-y-5 font-mono">
      <PageHeader
        title="Geofences"
        subtitle="Define regions, bind devices, review exit actions"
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
              New geofence
            </button>
          </div>
        }
      />

      <div className="rounded-xl bg-[#131B2A] border border-[#1E293B] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#1E293B] bg-[#0B0F17]/70 text-[10px] uppercase text-[#94A3B8]">
              <th className="py-3 px-4">Name</th>
              <th className="py-3 px-4">Center</th>
              <th className="py-3 px-4">Radius</th>
              <th className="py-3 px-4">On exit</th>
              <th className="py-3 px-4">Active</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E293B]">
            {isLoading && (
              <tr>
                <td colSpan={5} className="py-10 text-center text-[#94A3B8]">
                  Loading geofences…
                </td>
              </tr>
            )}
            {isError && (
              <tr>
                <td colSpan={5} className="py-10 text-center text-[#F43F5E]">
                  Failed to load.{' '}
                  <button type="button" className="underline" onClick={() => void refetch()}>
                    Retry
                  </button>
                </td>
              </tr>
            )}
            {!isLoading && !isError && fences.length === 0 && (
              <tr>
                <td colSpan={5} className="py-10 text-center text-[#64748B]">
                  No geofences configured.
                </td>
              </tr>
            )}
            {(fences as Geofence[]).map((f) => (
              <tr key={f.id} className="hover:bg-[#0B0F17]/40">
                <td className="py-3 px-4 text-[#F1F5F9] flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5 text-[#38BDF8]" />
                  {f.name}
                </td>
                <td className="py-3 px-4 text-[#94A3B8]">
                  {f.lat?.toFixed?.(5)}, {f.lon?.toFixed?.(5)}
                </td>
                <td className="py-3 px-4 text-[#94A3B8]">{f.radius_m} m</td>
                <td className="py-3 px-4 text-[#FBBF24]">{f.on_exit_action || 'alert'}</td>
                <td className="py-3 px-4">
                  <span className={f.active === false ? 'text-[#64748B]' : 'text-[#34D399]'}>
                    {f.active === false ? 'inactive' : 'active'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section className="rounded-xl bg-[#131B2A] border border-[#1E293B] p-4 space-y-3">
        <h3 className="text-xs font-bold text-[#38BDF8]">Bind device to geofence</h3>
        <div className="flex flex-wrap gap-2">
          <select
            value={bindFence}
            onChange={(e) => setBindFence(e.target.value)}
            className="px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-xs text-[#F1F5F9]"
          >
            <option value="">Geofence…</option>
            {(fences as Geofence[]).map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
          <select
            value={bindDevice}
            onChange={(e) => setBindDevice(e.target.value)}
            className="px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-xs text-[#F1F5F9]"
          >
            <option value="">Device…</option>
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label || d.id}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!bindFence || !bindDevice || bind.isPending}
            onClick={() => bind.mutate({ fenceId: bindFence, deviceId: bindDevice })}
            className="px-4 py-2 rounded bg-[#38BDF8] text-[#0B0F17] font-bold text-xs disabled:opacity-40"
          >
            {bind.isPending ? 'Binding…' : 'Bind'}
          </button>
        </div>
        {bind.isSuccess && <p className="text-[11px] text-[#34D399]">Device bound.</p>}
        {bind.isError && (
          <p className="text-[11px] text-[#F43F5E]">{(bind.error as Error)?.message || 'Bind failed'}</p>
        )}
      </section>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create geofence">
        <form
          className="space-y-3 text-xs"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate({
              name: name.trim(),
              lat: Number(lat),
              lon: Number(lon),
              radius_m: Number(radius),
              on_exit_action: onExit,
            });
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
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-[#94A3B8] mb-1">LAT</label>
              <input
                required
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#94A3B8] mb-1">LON</label>
              <input
                required
                value={lon}
                onChange={(e) => setLon(e.target.value)}
                className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">RADIUS (m)</label>
            <input
              required
              value={radius}
              onChange={(e) => setRadius(e.target.value)}
              className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">ON EXIT</label>
            <select
              value={onExit}
              onChange={(e) => setOnExit(e.target.value)}
              className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
            >
              <option value="alert">alert</option>
              <option value="lock">lock</option>
              <option value="wipe">wipe</option>
              <option value="notify">notify</option>
            </select>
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
