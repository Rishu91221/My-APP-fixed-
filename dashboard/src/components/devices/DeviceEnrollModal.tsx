import React, { useState } from 'react';
import { Modal } from '@/components/layout/Modal';
import { useEnrollDevice } from '@/hooks/useDevices';
import { operatorPublicKeyHex } from '@/lib/operatorSeal';
import type { EnrollResponse } from '@/types/device';

export interface DeviceEnrollModalProps {
  open: boolean;
  onClose: () => void;
  onEnrolled?: (result: EnrollResponse) => void;
}

export function DeviceEnrollModal({ open, onClose, onEnrolled }: DeviceEnrollModalProps) {
  const enrollMutation = useEnrollDevice();

  const [label, setLabel] = useState('');
  const [platform, setPlatform] = useState<'android' | 'linux' | 'windows' | 'macos'>('android');
  const [hostname, setHostname] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    setError(null);

    try {
      // Backend requires the operator X25519 public key so the device can pin it.
      const operator_pub_hex = await operatorPublicKeyHex();
      if (!operator_pub_hex || operator_pub_hex.length !== 64) {
        throw new Error('operator public key unavailable or invalid length');
      }

      const result = await enrollMutation.mutateAsync({
        label: label.trim(),
        platform,
        operator_pub_hex,
        server_url: window.location.origin,
        ...(hostname.trim() ? { hostname: hostname.trim() } : {}),
      });

      setLabel('');
      setHostname('');
      onEnrolled?.(result);
      onClose();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Enrollment failed';
      setError(message);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Enroll Endpoint Agent"
      subtitle="Provision a new device identity in the control plane"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded bg-[#0B0F17] border border-[#1E293B] text-xs text-[#94A3B8]"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="device-enroll-modal-form"
            disabled={enrollMutation.isPending || !label.trim()}
            className="px-4 py-1.5 rounded bg-[#38BDF8] hover:bg-[#38BDF8]/90 disabled:opacity-50 text-[#0B0F17] font-bold text-xs"
          >
            {enrollMutation.isPending ? 'Provisioning...' : 'Enroll Endpoint'}
          </button>
        </>
      }
    >
      <form id="device-enroll-modal-form" onSubmit={handleSubmit} className="space-y-4 font-mono">
        <div>
          <label className="block text-[11px] text-[#94A3B8] mb-1">ENDPOINT LABEL</label>
          <input
            type="text"
            required
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="alpha-device-01"
            className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] focus:border-[#38BDF8] focus:outline-none text-[#F1F5F9]"
          />
        </div>

        <div>
          <label className="block text-[11px] text-[#94A3B8] mb-1">PLATFORM</label>
          <select
            value={platform}
            onChange={(e) => setPlatform(e.target.value as typeof platform)}
            className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
          >
            <option value="android">android</option>
            <option value="linux">linux</option>
            <option value="windows">windows</option>
            <option value="macos">macos</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-[#94A3B8] mb-1">HOSTNAME (optional)</label>
          <input
            type="text"
            value={hostname}
            onChange={(e) => setHostname(e.target.value)}
            placeholder="optional"
            className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] focus:border-[#38BDF8] focus:outline-none text-[#F1F5F9]"
          />
        </div>

        <p className="text-[10px] text-[#64748B]">
          Operator X25519 public key is attached automatically from the local key store
          (<code className="text-[#94A3B8]">operator_pub_hex</code>).
        </p>

        {error && (
          <p className="text-[11px] text-[#F43F5E] border border-[#F43F5E]/40 rounded px-2 py-1.5 bg-[#F43F5E]/10">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
