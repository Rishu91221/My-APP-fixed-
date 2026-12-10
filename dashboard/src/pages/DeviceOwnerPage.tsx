import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import * as QRCode from 'qrcode';
import { useSearchParams } from 'react-router-dom';
import {
  Building2,
  Camera,
  CheckCircle2,
  KeyRound,
  Lock,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Terminal,
  VolumeX,
  XCircle,
  AlertTriangle,
  Info,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { useCreateTask, useTasks } from '@/hooks/useTasks';
import { useDevices } from '@/hooks/useDevices';
import { isDestructiveCapability } from '@/types/task';

function pickResult(task: any): any {
  if (!task) return null;
  const r = task.result ?? task.output ?? task.payload_result;
  if (typeof r === 'string') {
    try {
      return JSON.parse(r);
    } catch {
      return { raw: r };
    }
  }
  return r;
}

type SectionId = 'overview' | 'provision' | 'security' | 'apps' | 'policies' | 'danger';

const SECTIONS: { id: SectionId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'provision', label: 'Enrollment' },
  { id: 'security', label: 'Security' },
  { id: 'apps', label: 'Apps' },
  { id: 'policies', label: 'Policies' },
  { id: 'danger', label: 'Lock / Wipe' },
];

// ---------- Small UI helpers ----------

function Btn({
  label,
  onClick,
  tone = 'default',
  disabled,
  icon,
}: {
  label: string;
  onClick: () => void;
  tone?: 'default' | 'primary' | 'danger' | 'success';
  disabled?: boolean;
  icon?: ReactNode;
}) {
  const tones = {
    default: 'bg-[#1A253A] text-[#E2E8F0] border-[#1E293B] hover:bg-[#243044]',
    primary: 'bg-[#0EA5E9]/15 text-[#38BDF8] border-[#0EA5E9]/40 hover:bg-[#0EA5E9]/25',
    danger: 'bg-[#F43F5E]/10 text-[#F43F5E] border-[#F43F5E]/30 hover:bg-[#F43F5E]/20',
    success: 'bg-[#22C55E]/10 text-[#22C55E] border-[#22C55E]/30 hover:bg-[#22C55E]/20',
  };
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition disabled:opacity-50 ${tones[tone]}`}
    >
      {icon}
      {label}
    </button>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
}) {
  return (
    <label className="text-[11px] text-[#94A3B8] space-y-1 block">
      <span>{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-xs text-[#F1F5F9] placeholder:text-[#475569]"
      />
    </label>
  );
}

function StatusPill({
  ok,
  label,
  unknown,
}: {
  ok?: boolean | null;
  label: string;
  unknown?: boolean;
}) {
  if (unknown || ok === null || ok === undefined) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#1E293B] text-[#94A3B8] border border-[#334155]">
        <Info className="w-3 h-3" /> {label}
      </span>
    );
  }
  if (ok) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#22C55E]/15 text-[#22C55E] border border-[#22C55E]/30">
        <CheckCircle2 className="w-3 h-3" /> {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#F43F5E]/15 text-[#F43F5E] border border-[#F43F5E]/30">
      <XCircle className="w-3 h-3" /> {label}
    </span>
  );
}

function KvRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 border-b border-[#1E293B]/60 last:border-0">
      <span className="text-[11px] text-[#64748B] shrink-0">{label}</span>
      <span className="text-[11px] text-[#E2E8F0] text-right break-all">{value ?? '—'}</span>
    </div>
  );
}

function Card({
  title,
  icon,
  children,
  actions,
}: {
  title: string;
  icon?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="p-4 rounded-xl border border-[#1E293B] bg-[#131B2A] space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#F1F5F9]">
          {icon}
          {title}
        </div>
        {actions && <div className="flex flex-wrap gap-1.5">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

// ---------- Structured status views (no raw JSON) ----------

function OwnershipCard({ status }: { status: any | null }) {
  if (!status) {
    return (
      <div className="text-[11px] text-[#64748B] py-6 text-center">
        No status yet. Click <strong className="text-[#94A3B8]">Status</strong> to probe the device.
      </div>
    );
  }

  const isDeviceOwner =
    status.device_owner === true ||
    status.is_device_owner === true ||
    status.level === 'device_owner' ||
    status.owner_type === 'device_owner';
  const isProfileOwner =
    status.profile_owner === true ||
    status.is_profile_owner === true ||
    status.level === 'profile_owner';
  const isAdmin = status.admin_active === true || status.device_admin === true;
  const packageName = status.package_name || status.admin_package || status.pkg;
  const component = status.admin_component || status.component;
  const apiLevel = status.api_level || status.sdk_int;
  const rawLevel = status.level || status.owner_level || (isDeviceOwner ? 'device_owner' : isProfileOwner ? 'profile_owner' : 'none');

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <StatusPill ok={isDeviceOwner} label={isDeviceOwner ? 'Device Owner' : 'Not Device Owner'} />
        <StatusPill ok={isProfileOwner} label={isProfileOwner ? 'Profile Owner' : 'Not Profile Owner'} />
        <StatusPill ok={isAdmin} label={isAdmin ? 'Admin Active' : 'Admin Inactive'} />
      </div>
      <div className="rounded-lg bg-[#0B0F17] border border-[#1E293B] px-3 py-2">
        <KvRow label="Ownership level" value={<span className="font-mono text-[#38BDF8]">{String(rawLevel)}</span>} />
        <KvRow label="Package" value={packageName ? <span className="font-mono">{String(packageName)}</span> : '—'} />
        <KvRow label="Admin component" value={component ? <span className="font-mono text-[10px]">{String(component)}</span> : '—'} />
        <KvRow label="API level" value={apiLevel != null ? String(apiLevel) : '—'} />
        {status.message && <KvRow label="Message" value={String(status.message)} />}
        {status.error && <KvRow label="Error" value={<span className="text-[#F43F5E]">{String(status.error)}</span>} />}
      </div>
      {!isDeviceOwner && (
        <div className="flex items-start gap-2 p-2.5 rounded-lg bg-[#F59E0B]/10 border border-[#F59E0B]/25 text-[11px] text-[#FBBF24]">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Device Owner is required for full MDM controls (kiosk, wipe, restrictions, silent install).
            Use the Enrollment section or factory-reset + QR provisioning.
          </span>
        </div>
      )}
    </div>
  );
}

function ComplianceCard({ compliance }: { compliance: any | null }) {
  const data = compliance?.compliance || compliance;
  if (!data) {
    return (
      <div className="text-[11px] text-[#64748B] py-6 text-center">
        No compliance data. Click <strong className="text-[#94A3B8]">Compliance</strong> to evaluate.
      </div>
    );
  }

  const entries = typeof data === 'object' && data !== null ? Object.entries(data) : [];
  const boolEntries = entries.filter(([, v]) => typeof v === 'boolean');
  const otherEntries = entries.filter(([, v]) => typeof v !== 'boolean');

  return (
    <div className="space-y-3">
      {boolEntries.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {boolEntries.map(([k, v]) => (
            <StatusPill key={k} ok={Boolean(v)} label={k.replace(/_/g, ' ')} />
          ))}
        </div>
      )}
      {otherEntries.length > 0 && (
        <div className="rounded-lg bg-[#0B0F17] border border-[#1E293B] px-3 py-2">
          {otherEntries.map(([k, v]) => (
            <KvRow
              key={k}
              label={k.replace(/_/g, ' ')}
              value={
                typeof v === 'object' ? (
                  <span className="font-mono text-[10px]">{JSON.stringify(v)}</span>
                ) : (
                  String(v)
                )
              }
            />
          ))}
        </div>
      )}
      {entries.length === 0 && (
        <div className="text-[11px] text-[#94A3B8]">Compliance payload received but contained no fields.</div>
      )}
    </div>
  );
}

function LastActionBar({ log, busy }: { log: string; busy: boolean }) {
  if (!log && !busy) return null;
  return (
    <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-[#1E293B] bg-[#0B0F17] text-[11px]">
      {busy ? (
        <>
          <RefreshCw className="w-3.5 h-3.5 text-[#38BDF8] animate-spin" />
          <span className="text-[#38BDF8]">Sending command…</span>
        </>
      ) : (
        <>
          <Terminal className="w-3.5 h-3.5 text-[#64748B]" />
          <span className="text-[#94A3B8] truncate">{log}</span>
        </>
      )}
    </div>
  );
}

// ---------- Main page ----------

export function DeviceOwnerPage() {
  const { data: devicesData } = useDevices();
  const devices = useMemo(() => {
    const d = devicesData as any;
    return (Array.isArray(d) ? d : d?.devices ?? d?.items ?? []) as any[];
  }, [devicesData]);

  const [searchParams] = useSearchParams();
  const [deviceId, setDeviceId] = useState('');
  const [status, setStatus] = useState<any | null>(null);
  const [compliance, setCompliance] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [section, setSection] = useState<SectionId>('overview');
  const [apkUrl, setApkUrl] = useState('');
  const [apkSignatureChecksum, setApkSignatureChecksum] = useState('');
  const [wifiSsid, setWifiSsid] = useState('');
  const [wifiPassword, setWifiPassword] = useState('');
  const [restrictionKey, setRestrictionKey] = useState('no_factory_reset');
  const [pkg, setPkg] = useState('');
  const [perm, setPerm] = useState('android.permission.CAMERA');
  const [apkPath, setApkPath] = useState('');
  const [kioskPkgs, setKioskPkgs] = useState('');
  const [passwordQuality, setPasswordQuality] = useState('alphanumeric');
  const [minLength, setMinLength] = useState('8');
  const [hardenProfile, setHardenProfile] = useState('enterprise');
  const [globalSetting, setGlobalSetting] = useState('adb_enabled');
  const [globalValue, setGlobalValue] = useState('0');
  const [lastLog, setLastLog] = useState('');
  const [provisioningQrPayload, setProvisioningQrPayload] = useState<string | null>(null);
  const [provisioningQrImage, setProvisioningQrImage] = useState<string | null>(null);
  const [mfaOpen, setMfaOpen] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [pendingAction, setPendingAction] = useState<{ capability: string; payload: Record<string, unknown> } | null>(null);

  const createTask = useCreateTask();
  const { data: tasksData } = useTasks({ limit: 80 });

  useEffect(() => {
    const fromQuery = searchParams.get('device') || searchParams.get('id') || '';
    if (fromQuery) {
      setDeviceId(fromQuery);
      return;
    }
    if (!deviceId && devices[0]?.id) setDeviceId(devices[0].id);
  }, [devices, deviceId, searchParams]);

  // Pull latest do_* results into structured state
  useEffect(() => {
    const list = Array.isArray(tasksData)
      ? tasksData
      : (tasksData as any)?.tasks ?? (tasksData as any)?.items ?? [];
    if (!Array.isArray(list) || !deviceId) return;

    const hits = list
      .filter(
        (t: any) =>
          t.device_id === deviceId &&
          typeof t.capability === 'string' &&
          t.capability.startsWith('do_')
      )
      .sort(
        (a: any, b: any) =>
          new Date(b.updated_at || b.created_at || 0).getTime() -
          new Date(a.updated_at || a.created_at || 0).getTime()
      );

    if (hits[0]) {
      const statusHit =
        hits.find((t: any) => t.capability === 'do_status' || t.capability === 'do_compliance') ||
        hits[0];
      const res = pickResult(statusHit);
      if (res && (statusHit.capability === 'do_status' || res.device_owner !== undefined || res.level)) {
        setStatus(res);
      }
      if (statusHit.capability === 'do_compliance' && res) setCompliance(res);

      // Keep a short human log instead of raw JSON dump
      const latest = pickResult(hits[0]);
      if (latest) {
        const summary =
          latest.ok === false
            ? `${hits[0].capability} failed${latest.error ? `: ${latest.error}` : ''}`
            : `${hits[0].capability} → ok`;
        setLastLog(summary);
      }
    }
  }, [tasksData, deviceId]);

  useEffect(() => {
    let cancelled = false;
    if (!provisioningQrPayload) {
      setProvisioningQrImage(null);
      return;
    }
    QRCode.toDataURL(provisioningQrPayload, { errorCorrectionLevel: 'M', margin: 2, width: 280 })
      .then((url) => {
        if (!cancelled) setProvisioningQrImage(url);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Unable to render provisioning QR');
      });
    return () => {
      cancelled = true;
    };
  }, [provisioningQrPayload]);

  const executeTask = useCallback(
    async (capability: string, payload: Record<string, unknown> = {}, mfa?: string) => {
      if (!deviceId) {
        setError('Select a device first');
        return;
      }
      setBusy(true);
      setError(null);
      if (capability === 'do_provision' && payload.action === 'qr') setProvisioningQrPayload(null);
      try {
        const task = await createTask.mutateAsync({
          device_id: deviceId,
          capability,
          priority: 8,
          payload,
          ...(mfa ? { mfa_code: mfa } : {}),
        });
        setLastLog(`${capability} → task ${task?.id ?? '?'}`);
      } catch (e: any) {
        const msg = e?.message || 'Failed to create task';
        setError(msg);
        setLastLog(`${capability} failed`);
        // If server demands MFA, open the dialog
        if (/mfa|authenticator|totp/i.test(msg)) {
          setPendingAction({ capability, payload });
          setMfaCode('');
          setMfaOpen(true);
        }
      } finally {
        setBusy(false);
      }
    },
    [deviceId, createTask]
  );

  const run = useCallback(
    async (capability: string, payload: Record<string, unknown> = {}) => {
      if (!deviceId) {
        setError('Select a device first');
        return;
      }
      if (isDestructiveCapability(capability)) {
        setPendingAction({ capability, payload });
        setMfaCode('');
        setMfaOpen(true);
        return;
      }
      await executeTask(capability, payload);
    },
    [deviceId, executeTask]
  );

  const confirmMfa = useCallback(async () => {
    if (!pendingAction) return;
    const code = mfaCode.trim();
    if (!code || code.length < 6) {
      setError('Enter a valid 6-digit authenticator code');
      return;
    }
    setMfaOpen(false);
    const { capability, payload } = pendingAction;
    setPendingAction(null);
    await executeTask(capability, payload, code);
    setMfaCode('');
  }, [pendingAction, mfaCode, executeTask]);

  const selectedDevice = devices.find((d: any) => d.id === deviceId);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Device Owner / MDM"
        description="Enterprise ownership, enrollment, policies, and compliance controls"
      />

      <div className="text-[11px] text-[#64748B] italic px-1">
        Every signal carries intent. Every action demands responsibility.
        <span className="not-italic text-[#64748B]"> — Hrishabh Singh</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Sidebar */}
        <div className="lg:col-span-3 space-y-3">
          <div className="p-3 rounded-xl border border-[#1E293B] bg-[#131B2A] space-y-2">
            <div className="text-[10px] uppercase tracking-wide text-[#64748B]">Target device</div>
            <select
              value={deviceId}
              onChange={(e) => setDeviceId(e.target.value)}
              className="w-full px-2 py-1.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-xs text-[#F1F5F9]"
            >
              <option value="">Select…</option>
              {devices.map((d: any) => (
                <option key={d.id} value={d.id}>
                  {(d.label || d.name || d.id).toString().slice(0, 40)}
                </option>
              ))}
            </select>
            {selectedDevice && (
              <div className="text-[10px] text-[#64748B] truncate">
                {selectedDevice.model || selectedDevice.manufacturer || 'Device'} ·{' '}
                {selectedDevice.id?.slice(0, 8)}…
              </div>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <Btn
                label="Status"
                onClick={() => void run('do_status')}
                tone="primary"
                disabled={busy || !deviceId}
                icon={<Shield className="w-3.5 h-3.5" />}
              />
              <Btn
                label="Compliance"
                onClick={() => void run('do_compliance')}
                disabled={busy || !deviceId}
                icon={<ShieldCheck className="w-3.5 h-3.5" />}
              />
            </div>
          </div>

          <div className="p-2 rounded-xl border border-[#1E293B] bg-[#131B2A]">
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSection(s.id)}
                className={`w-full text-left px-3 py-2 rounded-lg text-xs mb-1 transition ${
                  section === s.id
                    ? 'bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/30'
                    : 'text-[#94A3B8] hover:bg-[#1A253A] border border-transparent'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <LastActionBar log={lastLog} busy={busy} />
        </div>

        {/* Main content */}
        <div className="lg:col-span-9 space-y-4">
          {error && (
            <div className="flex items-start gap-2 p-3 rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 text-xs text-[#F43F5E]">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* OVERVIEW */}
          {section === 'overview' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Card
                title="Ownership"
                icon={<Shield className="w-4 h-4 text-[#38BDF8]" />}
                actions={
                  <Btn
                    label="Refresh"
                    onClick={() => void run('do_status')}
                    disabled={busy || !deviceId}
                    icon={<RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />}
                  />
                }
              >
                <OwnershipCard status={status} />
              </Card>

              <Card
                title="Compliance"
                icon={<ShieldCheck className="w-4 h-4 text-[#22C55E]" />}
                actions={
                  <Btn
                    label="Evaluate"
                    onClick={() => void run('do_compliance')}
                    disabled={busy || !deviceId}
                  />
                }
              >
                <ComplianceCard compliance={compliance} />
                <div className="flex flex-wrap gap-2 pt-1">
                  <Btn
                    label="Enterprise harden"
                    onClick={() => void run('do_harden', { profile: 'enterprise' })}
                    tone="primary"
                    disabled={busy || !deviceId}
                  />
                  <Btn
                    label="Strict"
                    onClick={() => void run('do_harden', { profile: 'strict' })}
                    disabled={busy || !deviceId}
                  />
                  <Btn
                    label="Kiosk"
                    onClick={() => void run('do_harden', { profile: 'kiosk' })}
                    disabled={busy || !deviceId}
                  />
                </div>
              </Card>
            </div>
          )}

          {/* PROVISION / ENROLLMENT */}
          {section === 'provision' && (
            <Card
              title="Enrollment (QR / managed provisioning)"
              icon={<Building2 className="w-4 h-4 text-[#38BDF8]" />}
            >
              <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                This generates an Android Enterprise Device Owner QR used during initial device setup.
                A normal installed app cannot promote itself to Device Owner. After provisioning,
                complete Agent enrollment through the standard flow.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <Field
                  label="APK download URL (HTTPS required)"
                  value={apkUrl}
                  onChange={setApkUrl}
                  placeholder="https://…/agent.apk"
                />
                <Field
                  label="APK signing cert SHA-256 (URL-safe Base64)"
                  value={apkSignatureChecksum}
                  onChange={setApkSignatureChecksum}
                  placeholder="32-byte certificate digest"
                />
                <Field label="Wi-Fi SSID (optional)" value={wifiSsid} onChange={setWifiSsid} />
                <Field
                  label="Wi-Fi password"
                  value={wifiPassword}
                  onChange={setWifiPassword}
                  type="password"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Btn
                  label="Generate provisioning QR"
                  tone="primary"
                  disabled={busy || !deviceId}
                  onClick={() => {
                    setError(null);
                    let parsedUrl: URL;
                    try {
                      parsedUrl = new URL(apkUrl.trim());
                    } catch {
                      setError('Enter a valid HTTPS APK download URL');
                      return;
                    }
                    if (parsedUrl.protocol !== 'https:') {
                      setError('APK download URL must use HTTPS');
                      return;
                    }
                    const checksum = apkSignatureChecksum.trim();
                    if (!/^[A-Za-z0-9_-]{43}=?$/.test(checksum)) {
                      setError(
                        'Enter the URL-safe Base64 SHA-256 signing-certificate checksum (32 bytes)'
                      );
                      return;
                    }
                    const payload: Record<string, unknown> = {
                      'android.app.extra.PROVISIONING_DEVICE_ADMIN_COMPONENT_NAME':
                        'com.platform.agent/com.platform.agent.oem.PlatformDeviceAdminReceiver',
                      'android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_NAME': 'com.platform.agent',
                      'android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_DOWNLOAD_LOCATION':
                        parsedUrl.toString(),
                      'android.app.extra.PROVISIONING_DEVICE_ADMIN_SIGNATURE_CHECKSUM': checksum,
                      'android.app.extra.PROVISIONING_LEAVE_ALL_SYSTEM_APPS_ENABLED': true,
                    };
                    if (wifiSsid.trim()) {
                      payload['android.app.extra.PROVISIONING_WIFI_SSID'] = wifiSsid.trim();
                      if (wifiPassword) {
                        payload['android.app.extra.PROVISIONING_WIFI_PASSWORD'] = wifiPassword;
                        payload['android.app.extra.PROVISIONING_WIFI_SECURITY_TYPE'] = 'WPA';
                      }
                    }
                    setProvisioningQrPayload(JSON.stringify(payload));
                    void run('do_provision', {
                      action: 'qr',
                      apk_url: parsedUrl.toString(),
                      wifi_ssid: wifiSsid.trim() || undefined,
                      wifi_password: wifiPassword || undefined,
                    });
                  }}
                />
                <Btn
                  label="Start managed provisioning"
                  disabled={busy || !deviceId}
                  onClick={() => void run('do_provision', { action: 'start' })}
                />
              </div>

              {provisioningQrImage && (
                <div className="mt-3 p-4 rounded-xl bg-[#0B0F17] border border-[#1E293B] flex flex-col sm:flex-row items-start gap-4">
                  <img
                    src={provisioningQrImage}
                    alt="Provisioning QR"
                    className="w-[200px] h-[200px] rounded-lg border border-[#1E293B] bg-white"
                  />
                  <div className="space-y-2 text-[11px] text-[#94A3B8]">
                    <p className="text-[#E2E8F0] font-medium">Scan during device setup</p>
                    <p>
                      Factory-reset the device, then scan this QR on the welcome screen (or use
                      Android Enterprise zero-touch / NFC).
                    </p>
                    <p className="text-[#64748B]">
                      The QR encodes the admin component, download URL, and signature checksum.
                    </p>
                  </div>
                </div>
              )}
            </Card>
          )}

          {/* SECURITY */}
          {section === 'security' && (
            <div className="space-y-3">
              <Card
                title="Password & lockdown"
                icon={<KeyRound className="w-4 h-4 text-[#F59E0B]" />}
              >
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  <label className="text-[11px] text-[#94A3B8] space-y-1">
                    <span>Password quality</span>
                    <select
                      value={passwordQuality}
                      onChange={(e) => setPasswordQuality(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-xs"
                    >
                      <option value="numeric">numeric</option>
                      <option value="alphanumeric">alphanumeric</option>
                      <option value="complex">complex</option>
                      <option value="unspecified">unspecified</option>
                    </select>
                  </label>
                  <Field label="Min length" value={minLength} onChange={setMinLength} />
                  <label className="text-[11px] text-[#94A3B8] space-y-1">
                    <span>Harden profile</span>
                    <select
                      value={hardenProfile}
                      onChange={(e) => setHardenProfile(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-xs"
                    >
                      <option value="enterprise">enterprise</option>
                      <option value="kiosk">kiosk</option>
                      <option value="strict">strict</option>
                    </select>
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Btn
                    label="Apply password policy"
                    tone="primary"
                    disabled={busy || !deviceId}
                    onClick={() =>
                      void run('do_password_policy', {
                        quality: passwordQuality,
                        min_length: Number(minLength) || 8,
                        max_failed_wipe: 10,
                        max_time_to_lock_ms: 300000,
                      })
                    }
                  />
                  <Btn
                    label="Apply harden profile"
                    disabled={busy || !deviceId}
                    onClick={() => void run('do_harden', { profile: hardenProfile })}
                  />
                </div>
              </Card>

              <Card title="Camera, audio & keyguard" icon={<Camera className="w-4 h-4 text-[#38BDF8]" />}>
                <div className="flex flex-wrap gap-2">
                  <Btn label="Camera OFF" disabled={busy || !deviceId} onClick={() => void run('do_camera_policy', { enabled: false })} />
                  <Btn label="Camera ON" disabled={busy || !deviceId} onClick={() => void run('do_camera_policy', { enabled: true })} />
                  <Btn label="Mute" disabled={busy || !deviceId} onClick={() => void run('do_mute', { muted: true })} icon={<VolumeX className="w-3.5 h-3.5" />} />
                  <Btn label="Unmute" disabled={busy || !deviceId} onClick={() => void run('do_mute', { muted: false })} />
                  <Btn label="Keyguard disable" disabled={busy || !deviceId} onClick={() => void run('do_keyguard', { disabled: true })} />
                  <Btn label="Keyguard enable" disabled={busy || !deviceId} onClick={() => void run('do_keyguard', { disabled: false })} />
                  <Btn label="Status bar disable" disabled={busy || !deviceId} onClick={() => void run('do_status_bar', { disabled: true })} />
                  <Btn label="Status bar enable" disabled={busy || !deviceId} onClick={() => void run('do_status_bar', { disabled: false })} />
                </div>
              </Card>

              <Card title="Restrictions & global settings" icon={<Lock className="w-4 h-4 text-[#C084FC]" />}>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <Field label="Restriction key" value={restrictionKey} onChange={setRestrictionKey} placeholder="no_factory_reset" />
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Global setting" value={globalSetting} onChange={setGlobalSetting} />
                    <Field label="Value" value={globalValue} onChange={setGlobalValue} />
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Btn
                    label="Set restriction"
                    tone="primary"
                    disabled={busy || !deviceId}
                    onClick={() => void run('do_restriction', { key: restrictionKey, value: true })}
                  />
                  <Btn
                    label="Clear restriction"
                    disabled={busy || !deviceId}
                    onClick={() => void run('do_restriction', { key: restrictionKey, value: false })}
                  />
                  <Btn
                    label="Set global setting"
                    disabled={busy || !deviceId}
                    onClick={() =>
                      void run('do_global_setting', { key: globalSetting, value: globalValue })
                    }
                  />
                </div>
              </Card>
            </div>
          )}

          {/* APPS */}
          {section === 'apps' && (
            <div className="space-y-3">
              <Card title="App control" icon={<Smartphone className="w-4 h-4 text-[#38BDF8]" />}>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <Field label="Package name" value={pkg} onChange={setPkg} placeholder="com.example.app" />
                  <Field label="Permission" value={perm} onChange={setPerm} placeholder="android.permission.CAMERA" />
                  <Field label="APK path (on device)" value={apkPath} onChange={setApkPath} placeholder="/data/local/tmp/app.apk" />
                  <Field label="Kiosk packages (comma)" value={kioskPkgs} onChange={setKioskPkgs} placeholder="com.example.kiosk" />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Btn label="Hide app" disabled={busy || !deviceId || !pkg} onClick={() => void run('do_hide_app', { package: pkg, hide: true })} />
                  <Btn label="Unhide app" disabled={busy || !deviceId || !pkg} onClick={() => void run('do_hide_app', { package: pkg, hide: false })} />
                  <Btn label="Suspend app" disabled={busy || !deviceId || !pkg} onClick={() => void run('do_suspend_app', { package: pkg, suspend: true })} />
                  <Btn label="Unsuspend" disabled={busy || !deviceId || !pkg} onClick={() => void run('do_suspend_app', { package: pkg, suspend: false })} />
                  <Btn label="Clear app data" disabled={busy || !deviceId || !pkg} onClick={() => void run('do_clear_app_data', { package: pkg })} tone="danger" />
                  <Btn label="Grant permission" disabled={busy || !deviceId || !pkg} onClick={() => void run('do_grant_permission', { package: pkg, permission: perm })} />
                  <Btn label="Block uninstall" disabled={busy || !deviceId || !pkg} onClick={() => void run('do_uninstall_block', { package: pkg, block: true })} />
                  <Btn label="Allow uninstall" disabled={busy || !deviceId || !pkg} onClick={() => void run('do_uninstall_block', { package: pkg, block: false })} />
                </div>
              </Card>

              <Card title="Install / Kiosk" icon={<Terminal className="w-4 h-4 text-[#22C55E]" />}>
                <div className="flex flex-wrap gap-2">
                  <Btn
                    label="Silent install APK"
                    tone="primary"
                    disabled={busy || !deviceId || !apkPath}
                    onClick={() => void run('do_install_apk', { path: apkPath })}
                  />
                  <Btn
                    label="Install status"
                    disabled={busy || !deviceId}
                    onClick={() => void run('do_install_status')}
                  />
                  <Btn
                    label="Enable kiosk"
                    disabled={busy || !deviceId}
                    onClick={() =>
                      void run('do_kiosk', {
                        enabled: true,
                        packages: kioskPkgs
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                  />
                  <Btn
                    label="Disable kiosk"
                    disabled={busy || !deviceId}
                    onClick={() => void run('do_kiosk', { enabled: false })}
                  />
                  <Btn
                    label="Uninstall package"
                    tone="danger"
                    disabled={busy || !deviceId || !pkg}
                    onClick={() => void run('do_uninstall', { package: pkg })}
                  />
                </div>
              </Card>
            </div>
          )}

          {/* POLICIES */}
          {section === 'policies' && (
            <Card title="Policy controls" icon={<Shield className="w-4 h-4 text-[#38BDF8]" />}>
              <div className="flex flex-wrap gap-2">
                <Btn label="Auto time ON" disabled={busy || !deviceId} onClick={() => void run('do_auto_time', { enabled: true })} />
                <Btn label="Auto time OFF" disabled={busy || !deviceId} onClick={() => void run('do_auto_time', { enabled: false })} />
                <Btn
                  label="Screen capture OFF"
                  disabled={busy || !deviceId}
                  onClick={() => void run('do_screen_capture_policy', { enabled: false })}
                />
                <Btn
                  label="Screen capture ON"
                  disabled={busy || !deviceId}
                  onClick={() => void run('do_screen_capture_policy', { enabled: true })}
                />
                <Btn
                  label="OS update policy (postpone)"
                  disabled={busy || !deviceId}
                  onClick={() => void run('do_os_update_policy', { policy: 'postpone' })}
                />
                <Btn
                  label="Apply MDM policy"
                  tone="primary"
                  disabled={busy || !deviceId}
                  onClick={() => void run('mdm_policy_apply', {})}
                />
              </div>
              <p className="text-[11px] text-[#64748B] pt-1">
                Signed policy apply requires the Ed25519 public key to be configured on the agent.
                Destructive or fleet-wide policies should go through dual-control approvals when enabled.
              </p>
            </Card>
          )}

          {/* DANGER */}
          {section === 'danger' && (
            <Card
              title="Lock / Wipe / Reboot"
              icon={<ShieldAlert className="w-4 h-4 text-[#F43F5E]" />}
            >
              <div className="flex items-start gap-2 p-3 rounded-lg bg-[#F43F5E]/10 border border-[#F43F5E]/25 text-[11px] text-[#FDA4AF] mb-3">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  These actions are destructive. They require Device Owner (or appropriate admin)
                  and are subject to MFA / dual-control when configured on the backend.
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Btn
                  label="Lock device"
                  tone="primary"
                  disabled={busy || !deviceId}
                  onClick={() => void run('do_lock')}
                  icon={<Lock className="w-3.5 h-3.5" />}
                />
                <Btn
                  label="Reboot"
                  disabled={busy || !deviceId}
                  onClick={() => void run('do_reboot')}
                />
                <Btn
                  label="Factory reset (wipe)"
                  tone="danger"
                  disabled={busy || !deviceId}
                  onClick={() => void run('do_wipe')}
                />
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* MFA step-up for destructive Device Owner actions */}
      {mfaOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="do-mfa-title"
            className="w-full max-w-md rounded-xl border border-[#1E293B] bg-[#131B2A] p-5 space-y-4 shadow-xl"
          >
            <div>
              <h2 id="do-mfa-title" className="text-sm font-semibold text-[#F1F5F9]">
                Confirm with authenticator
              </h2>
              <p className="text-[11px] text-[#94A3B8] mt-1">
                <span className="text-[#38BDF8] font-mono">{pendingAction?.capability}</span>
                {' '}requires a fresh MFA code (destructive capability).
              </p>
            </div>
            <label className="block text-[11px] text-[#94A3B8] space-y-1">
              <span>Authenticator code</span>
              <input
                autoFocus
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={12}
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value.replace(/\s+/g, ''))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void confirmMfa();
                }}
                placeholder="6-digit code"
                className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-sm text-[#F1F5F9] tracking-widest"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setMfaOpen(false);
                  setPendingAction(null);
                  setMfaCode('');
                }}
                className="px-3 py-1.5 rounded-lg text-xs border border-[#1E293B] text-[#94A3B8] hover:bg-[#1A253A]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || mfaCode.trim().length < 6}
                onClick={() => void confirmMfa()}
                className="px-3 py-1.5 rounded-lg text-xs border border-[#0EA5E9]/40 bg-[#0EA5E9]/15 text-[#38BDF8] disabled:opacity-50"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
