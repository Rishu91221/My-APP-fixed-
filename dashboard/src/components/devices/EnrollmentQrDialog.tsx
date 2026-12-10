import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface EnrollmentQrDialogProps {
  payload: string | null;
  onClose: () => void;
}

export function EnrollmentQrDialog({ payload, onClose }: EnrollmentQrDialogProps) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!payload) {
      setSrc(null);
      return;
    }
    QRCode.toDataURL(payload, { errorCorrectionLevel: 'M', margin: 1, width: 320 })
      .then((url) => {
        if (active) setSrc(url);
      })
      .catch(() => {
        if (active) setSrc(null);
      });
    return () => {
      active = false;
    };
  }, [payload]);

  if (!payload) return null;

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-sm space-y-4 rounded-md bg-background p-6 font-mono">
        <h2 className="text-lg font-semibold">Scan with the device</h2>
        <p className="text-sm">
          This code is shown once and contains the device's keys. Scan it now, then close this window.
        </p>
        {src ? (
          <img src={src} alt="Device enrollment QR code" className="mx-auto" />
        ) : (
          <p className="text-sm">Generating code...</p>
        )}
        <button type="button" onClick={onClose} className="w-full rounded-md border px-4 py-2">
          Done
        </button>
      </div>
    </div>
  );
}
