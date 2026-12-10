import { useState } from 'react';
import { ShieldOff } from 'lucide-react';
import { Modal } from '@/components/layout/Modal';
import { useRevokeDevice } from '@/hooks/useDevices';
import type { DeviceRecord } from '@/types/device';
import { TypeToConfirm } from '@/components/common/TypeToConfirm';
import { clientAudit } from '@/lib/clientAudit';

export interface DeviceRevokeDialogProps {
  device: DeviceRecord | null;
  onClose: () => void;
  onRevoked?: (deviceId: string) => void;
}

export function DeviceRevokeDialog({ device, onClose, onRevoked }: DeviceRevokeDialogProps) {
  const revokeMutation = useRevokeDevice();
  const [reason, setReason] = useState('Administrative revocation by operator');
  const [wipeOnRevoke, setWipeOnRevoke] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [typedOk, setTypedOk] = useState(false);

  if (!device) return null;

  const canConfirm = typedOk && (!wipeOnRevoke || mfaCode.trim().length >= 6);

  const handleConfirm = async () => {
    if (!canConfirm) return;
    clientAudit('device.revoke', device.id, { wipe: wipeOnRevoke });
    await revokeMutation.mutateAsync({
      id: device.id,
      reason: reason.trim() || undefined,
      wipe_on_revoke: wipeOnRevoke,
      ...(wipeOnRevoke ? { mfa_code: mfaCode.trim() } : {}),
    });
    setMfaCode('');
    onRevoked?.(device.id);
    onClose();
  };

  return (
    <Modal
      open={Boolean(device)}
      onClose={onClose}
      title="Revoke Endpoint Access"
      subtitle={`Target: ${device.label || device.id}`}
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
            type="button"
            disabled={revokeMutation.isPending || !canConfirm}
            onClick={() => void handleConfirm()}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded bg-[#F43F5E] hover:bg-[#F43F5E]/90 disabled:opacity-50 text-white font-bold text-xs"
          >
            <ShieldOff className="w-3.5 h-3.5" />
            <span>{revokeMutation.isPending ? 'Revoking...' : 'Confirm Revocation'}</span>
          </button>
        </>
      }
    >
      <div className="space-y-4 font-mono text-xs">
        <p className="text-[#94A3B8] leading-relaxed">
          Revoking <span className="text-[#F1F5F9] font-semibold">{device.id}</span> invalidates its
          session credentials and blocks subsequent command dispatch.
        </p>

        <div>
          <label className="block text-[11px] text-[#94A3B8] mb-1">REVOCATION REASON</label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] focus:border-[#F43F5E] focus:outline-none text-[#F1F5F9]"
          />
        </div>

        <label className="flex items-start gap-2 text-[#94A3B8] leading-relaxed">
          <input
            type="checkbox"
            checked={wipeOnRevoke}
            onChange={(e) => setWipeOnRevoke(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            Wipe the device first. Access is revoked only after the device acknowledges the wipe, or
            automatically after 1 hour. Requires a fresh MFA code because wipe is a sensitive agent
            command.
          </span>
        </label>

        {wipeOnRevoke && (
          <div>
            <label className="block text-[11px] text-[#F59E0B] mb-1">
              MFA CODE (required for wipe-on-revoke)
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
          </div>
        )}

        <TypeToConfirm
          phrase="DELETE"
          label="Type DELETE to confirm revocation"
          onValidChange={setTypedOk}
        />
      </div>
    </Modal>
  );
}
