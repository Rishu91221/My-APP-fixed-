import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cpu, Plus, RefreshCw, Search, ShieldOff } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Modal } from '@/components/layout/Modal';
import { useDevices, useEnrollDevice, useRevokeDevice } from '@/hooks/useDevices';
import { DeviceRevokeDialog } from '@/components/devices/DeviceRevokeDialog';
import type { DeviceRecord } from '@/types/device';
import { useDeviceStore } from '@/store/deviceStore';
import { formatRelativeTime } from '@/lib/formatters';
import { EnrollmentQrDialog } from '@/components/devices/EnrollmentQrDialog';
import { operatorPublicKeyHex } from '@/lib/operatorSeal';

export function DevicesPage() {
  const { data: devices = [], isLoading, refetch } = useDevices();
  const enrollMutation = useEnrollDevice();
  const revokeMutation = useRevokeDevice();

  const statusFilter = useDeviceStore((s) => s.statusFilter);
  const platformFilter = useDeviceStore((s) => s.platformFilter);
  const searchQuery = useDeviceStore((s) => s.searchQuery);
  const setStatusFilter = useDeviceStore((s) => s.setStatusFilter);
  const setPlatformFilter = useDeviceStore((s) => s.setPlatformFilter);
  const setSearchQuery = useDeviceStore((s) => s.setSearchQuery);

  const [enrollOpen, setEnrollOpen] = useState(false);
  const [label, setLabel] = useState('');
  const [platform, setPlatform] = useState<'android' | 'linux' | 'windows' | 'macos'>('android');
  const [enrollmentToken, setEnrollmentToken] = useState('');
  const [qrPayload, setQrPayload] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<DeviceRecord | null>(null);

  const filtered = useMemo(() => {
    return devices.filter((dev) => {
      if (statusFilter !== 'ALL' && dev.status !== statusFilter) return false;
      if (platformFilter !== 'ALL' && dev.platform !== platformFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${dev.id} ${dev.label ?? ''} ${dev.hostname ?? ''} ${dev.platform ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [devices, statusFilter, platformFilter, searchQuery]);

  const handleEnrollSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    // Backend requires operator_pub_hex on enroll; also embed it in the QR for the agent.
    const operatorPub = await operatorPublicKeyHex();
    const result = await enrollMutation.mutateAsync({
      label: label.trim(),
      platform,
      operator_pub_hex: operatorPub,
      server_url: window.location.origin,
    });
    if (result.hmac_key_hex && result.x3dh_psk_hex) {
      setQrPayload(
        JSON.stringify({
          device_id: result.id ?? result.device_id,
          hmac_key_hex: result.hmac_key_hex,
          x3dh_psk_hex: result.x3dh_psk_hex,
          operator_pub_hex: operatorPub,
          server_url: result.server_url,
        })
      );
    }
    setLabel('');
    setEnrollmentToken('');
    setEnrollOpen(false);
  };

  return (
    <div className="space-y-6 font-mono">
      <PageHeader
        title="DEVICE FLEET"
        subtitle={`${filtered.length} of ${devices.length} enrolled endpoints matching active filters`}
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refetch()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#131B2A] hover:bg-[#1A253A] border border-[#1E293B] text-xs text-[#F1F5F9]"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setEnrollOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#38BDF8] hover:bg-[#38BDF8]/90 text-[#0B0F17] font-bold text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Enroll Device</span>
            </button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-3 p-3.5 rounded-xl bg-[#131B2A] border border-[#1E293B] text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search ID, label, or hostname..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] focus:border-[#38BDF8] focus:outline-none text-[#F1F5F9]"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-1.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
        >
          <option value="ALL">All Statuses</option>
          <option value="online">Online</option>
          <option value="active">Active</option>
          <option value="offline">Offline</option>
          <option value="revoked">Revoked</option>
        </select>

        <select
          value={platformFilter}
          onChange={(e) => setPlatformFilter(e.target.value)}
          className="px-3 py-1.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
        >
          <option value="ALL">All Platforms</option>
          <option value="android">Android</option>
          <option value="linux">Linux</option>
          <option value="windows">Windows</option>
          <option value="macos">macOS</option>
        </select>
      </div>

      <div className="rounded-xl bg-[#131B2A] border border-[#1E293B] overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#1E293B] bg-[#0B0F17]/70 text-[10px] uppercase text-[#94A3B8]">
              <th className="py-3 px-4">Endpoint</th>
              <th className="py-3 px-4">Platform</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">Last Seen</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E293B]">
            {isLoading && (
              <tr>
                <td colSpan={5} className="py-10 text-center text-[#94A3B8]">
                  Loading enrolled endpoints...
                </td>
              </tr>
            )}

            {!isLoading && filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="py-10 text-center text-[#64748B]">
                  No endpoints match the current filter criteria.
                </td>
              </tr>
            )}

            {filtered.map((dev) => {
              const isOnline = dev.status === 'online' || dev.status === 'active';
              return (
                <tr key={dev.id} className="hover:bg-[#1A253A]/60 transition-colors">
                  <td className="py-3 px-4">
                    <Link
                      to={`/devices/${dev.id}`}
                      className="font-semibold text-[#38BDF8] hover:underline flex items-center gap-2"
                    >
                      <Cpu className="w-3.5 h-3.5 shrink-0" />
                      <span>{dev.label || dev.hostname || dev.id}</span>
                    </Link>
                    <div className="text-[10px] text-[#64748B] mt-0.5">{dev.id}</div>
                  </td>
                  <td className="py-3 px-4 uppercase text-[#94A3B8]">{dev.platform || 'unknown'}</td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold uppercase border ${
                        isOnline
                          ? 'bg-[#22C55E]/10 text-[#22C55E] border-[#22C55E]/35'
                          : dev.status === 'revoked'
                            ? 'bg-[#F43F5E]/10 text-[#F43F5E] border-[#F43F5E]/35'
                            : 'bg-[#94A3B8]/10 text-[#94A3B8] border-[#1E293B]'
                      }`}
                    >
                      {dev.status || 'unknown'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-[#94A3B8]">
                    {dev.last_seen_at ? formatRelativeTime(dev.last_seen_at) : '—'}
                  </td>
                  <td className="py-3 px-4 text-right space-x-2">
                    <Link
                      to={`/devices/${dev.id}`}
                      className="inline-block px-2.5 py-1 rounded bg-[#0B0F17] hover:bg-[#1E293B] border border-[#1E293B] text-[11px] text-[#F1F5F9]"
                    >
                      Inspect
                    </Link>
                    <button
                      type="button"
                      disabled={
                        revokeMutation.isPending || dev.status === 'revoked' || dev.status === 'pending_revoke'
                      }
                      onClick={() => setRevokeTarget(dev)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#F43F5E]/10 hover:bg-[#F43F5E]/20 border border-[#F43F5E]/30 text-[11px] text-[#F43F5E]"
                    >
                      <ShieldOff className="w-3 h-3" />
                      <span>Revoke</span>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <EnrollmentQrDialog payload={qrPayload} onClose={() => setQrPayload(null)} />

      <Modal
        open={enrollOpen}
        onClose={() => setEnrollOpen(false)}
        title="Enroll New Endpoint"
        subtitle="Register an agent node with the command server"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEnrollOpen(false)}
              className="px-3 py-1.5 rounded bg-[#0B0F17] border border-[#1E293B] text-xs text-[#94A3B8]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="enroll-device-form"
              disabled={enrollMutation.isPending || !label.trim()}
              className="px-4 py-1.5 rounded bg-[#38BDF8] text-[#0B0F17] font-bold text-xs disabled:opacity-50"
            >
              {enrollMutation.isPending ? 'Enrolling...' : 'Enroll'}
            </button>
          </>
        }
      >
        <form id="enroll-device-form" onSubmit={handleEnrollSubmit} className="space-y-4">
          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">ENDPOINT LABEL</label>
            <input
              type="text"
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="field-node-01"
              className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] focus:border-[#38BDF8] focus:outline-none text-[#F1F5F9]"
            />
          </div>

          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">PLATFORM</label>
            <select
              value={platform}
              onChange={(e) =>
                setPlatform(e.target.value as 'android' | 'linux' | 'windows' | 'macos')
              }
              className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
            >
              <option value="android">Android</option>
              <option value="linux">Linux</option>
              <option value="windows">Windows</option>
              <option value="macos">macOS</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">
              ENROLLMENT TOKEN (OPTIONAL)
            </label>
            <input
              type="text"
              value={enrollmentToken}
              onChange={(e) => setEnrollmentToken(e.target.value)}
              placeholder="Leave blank to generate automatically"
              className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] focus:border-[#38BDF8] focus:outline-none text-[#F1F5F9]"
            />
          </div>
        </form>
      </Modal>
      <DeviceRevokeDialog device={revokeTarget} onClose={() => setRevokeTarget(null)} />
    </div>
  );
}
