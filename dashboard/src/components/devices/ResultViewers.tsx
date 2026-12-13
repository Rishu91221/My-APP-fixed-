import { useMemo, type ReactNode } from 'react';
import { UiTreeViewer, extractUiTree } from '@/components/devices/UiTreeViewer';
import {
  CheckCircle2,
  XCircle,
  Image as ImageIcon,
  Mic,
  MapPin,
  List,
  FileText,
  AlertTriangle,
  Info,
  Smartphone,
  Battery,
  Cpu,
  Wifi,
  Shield,
} from 'lucide-react';

/* ------------------------------------------------------------------ */
/* Shared decoding                                                    */
/* ------------------------------------------------------------------ */

export type DecodedPayload = {
  kind: 'image' | 'audio' | 'video' | 'json' | 'text' | 'invalid_b64';
  mimeType?: string;
  base64Data?: string;
  jsonValue?: unknown;
  textValue?: string;
};

export function base64ToArrayBuffer(b64: string): ArrayBuffer | null {
  try {
    const cleaned = b64.includes(',') ? b64.split(',', 2)[1] : b64;
    const binary = atob(cleaned.replace(/\s+/g, ''));
    const buffer = new ArrayBuffer(binary.length);
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return buffer;
  } catch {
    return null;
  }
}

const MEDIA_KEYS = [
  'jpeg_b64',
  'png_b64',
  'image_b64',
  'audio_b64',
  'ogg_b64',
  'opus_b64',
  'video_b64',
  'mp4_b64',
  'data_b64',
] as const;

export function extractMediaOrStructured(value: unknown, fallbackMime?: string): DecodedPayload {
  if (value === null || value === undefined) return { kind: 'text', textValue: '' };

  if (typeof value === 'string') {
    const trimmed = value.trim();
    const semi = trimmed.indexOf(';');
    const lowerMime = (fallbackMime || '').toLowerCase();
    if (lowerMime.startsWith('image/')) return { kind: 'image', mimeType: lowerMime, base64Data: trimmed };
    if (lowerMime.startsWith('audio/')) return { kind: 'audio', mimeType: lowerMime, base64Data: trimmed };
    if (trimmed.startsWith('data:image/')) {
      const mimePart = (semi > 5 ? trimmed.slice(5, semi) : '') || 'image/jpeg';
      return { kind: 'image', mimeType: mimePart, base64Data: trimmed };
    }
    if (trimmed.startsWith('data:audio/')) {
      const mimePart = (semi > 5 ? trimmed.slice(5, semi) : '') || 'audio/ogg; codecs=opus';
      return { kind: 'audio', mimeType: mimePart, base64Data: trimmed };
    }
    if (trimmed.startsWith('/9j/')) return { kind: 'image', mimeType: 'image/jpeg', base64Data: trimmed };
    if (trimmed.startsWith('iVBOR')) return { kind: 'image', mimeType: 'image/png', base64Data: trimmed };
    try {
      return { kind: 'json', jsonValue: JSON.parse(trimmed) };
    } catch {
      return { kind: 'text', textValue: value };
    }
  }

  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const pngB64 = typeof record.png_b64 === 'string' ? record.png_b64 : undefined;
    const jpegB64 = typeof record.jpeg_b64 === 'string' ? record.jpeg_b64 : undefined;
    const genericImgB64 = typeof record.image_b64 === 'string' ? record.image_b64 : undefined;
    const dataB64 = typeof record.data_b64 === 'string' ? record.data_b64 : undefined;
    const audioB64 =
      typeof record.audio_b64 === 'string'
        ? record.audio_b64
        : typeof record.ogg_b64 === 'string'
          ? record.ogg_b64
          : typeof record.opus_b64 === 'string'
            ? record.opus_b64
            : undefined;

    if (pngB64) return { kind: 'image', mimeType: 'image/png', base64Data: pngB64 };
    if (jpegB64) return { kind: 'image', mimeType: 'image/jpeg', base64Data: jpegB64 };
    if (genericImgB64) {
      return {
        kind: 'image',
        mimeType:
          typeof record.mime_type === 'string' && record.mime_type.startsWith('image/')
            ? record.mime_type
            : 'image/jpeg',
        base64Data: genericImgB64,
      };
    }
    if (audioB64) {
      return {
        kind: 'audio',
        mimeType:
          typeof record.mime_type === 'string' && record.mime_type.startsWith('audio/')
            ? record.mime_type
            : 'audio/ogg; codecs=opus',
        base64Data: audioB64,
      };
    }
    
    const videoB64 =
      typeof record.video_b64 === 'string'
        ? record.video_b64
        : typeof record.mp4_b64 === 'string'
          ? record.mp4_b64
          : undefined;
    if (videoB64) {
      return {
        kind: 'video' as const,
        mimeType:
          typeof record.mime_type === 'string' && record.mime_type.startsWith('video/')
            ? record.mime_type
            : 'video/mp4',
        base64Data: videoB64,
      };
    }

    if (dataB64) return extractMediaOrStructured(dataB64, typeof record.mime_type === 'string' ? record.mime_type : fallbackMime);
    return { kind: 'json', jsonValue: value };
  }

  return { kind: 'text', textValue: String(value) };
}

export function decodeResultPayload(entry: any, fallbackMime?: string): DecodedPayload {
  if (!entry) return { kind: 'text', textValue: '' };

  if (typeof entry === 'string') return extractMediaOrStructured(entry, fallbackMime);

  if (typeof entry === 'object' && entry !== null) {
    const self = extractMediaOrStructured(entry, fallbackMime || entry.mime_type);
    if (self.kind === 'image' || self.kind === 'audio' || self.kind === 'video') return self;

    for (const key of ['result', 'output', 'payload_result', 'data', 'payload'] as const) {
      const nested = (entry as any)[key];
      if (nested === undefined || nested === null) continue;
      const decoded = extractMediaOrStructured(nested, fallbackMime || entry.mime_type);
      if (decoded.kind === 'image' || decoded.kind === 'audio' || decoded.kind === 'video') return decoded;
      if (decoded.kind === 'json' && decoded.jsonValue && typeof decoded.jsonValue === 'object') {
        const deeper = extractMediaOrStructured(decoded.jsonValue, fallbackMime);
        if (deeper.kind === 'image' || deeper.kind === 'audio') return deeper;
      }
    }

    return self.kind === 'json' ? self : extractMediaOrStructured(entry, fallbackMime);
  }

  return { kind: 'json', jsonValue: entry };
}

/* ------------------------------------------------------------------ */
/* UI primitives                                                      */
/* ------------------------------------------------------------------ */

function Panel({
  title,
  icon,
  children,
  tone = 'default',
  actions,
}: {
  title: string;
  icon?: ReactNode;
  children: ReactNode;
  tone?: 'default' | 'ok' | 'error' | 'warn';
  actions?: ReactNode;
}) {
  const border =
    tone === 'ok'
      ? 'border-[#22C55E]/30'
      : tone === 'error'
        ? 'border-[#F43F5E]/30'
        : tone === 'warn'
          ? 'border-[#F59E0B]/30'
          : 'border-[#1E293B]';
  return (
    <div className={`rounded-xl border ${border} bg-[#0B0F17] overflow-hidden`}>
      <div className="px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-semibold text-[#E2E8F0] border-b border-[#1E293B]/80">
        <span className="flex items-center gap-2">
          {icon}
          {title}
        </span>
        {actions}
      </div>
      <div className="p-3">{children}</div>
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
  icon,
}: {
  label: string;
  value: string;
  sub?: string;
  icon?: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-[#1E293B] bg-[#131B2A] p-3">
      <div className="flex items-center gap-2 text-[10px] uppercase tracking-wide text-[#64748B] mb-1">
        {icon}
        {label}
      </div>
      <div className="text-sm font-semibold text-[#F1F5F9] truncate">{value}</div>
      {sub ? <div className="text-[10px] text-[#94A3B8] mt-0.5 truncate">{sub}</div> : null}
    </div>
  );
}

function prettyKey(k: string): string {
  return k
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatValue(v: unknown): string {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'number') {
    if (Number.isFinite(v) && Math.abs(v) >= 1_000_000 && !Number.isInteger(v * 100)) {
      return v.toLocaleString();
    }
    return String(v);
  }
  if (typeof v === 'string') return v.length > 200 ? `${v.slice(0, 200)}…` : v;
  if (Array.isArray(v)) return `${v.length} items`;
  if (typeof v === 'object') return 'Details';
  return String(v);
}

/* ------------------------------------------------------------------ */
/* Viewers                                                            */
/* ------------------------------------------------------------------ */

function ImageViewer({ mimeType, base64Data }: { mimeType?: string; base64Data: string }) {
  const src = base64Data.startsWith('data:')
    ? base64Data
    : `data:${mimeType || 'image/jpeg'};base64,${base64Data}`;
  return (
    <Panel title="Image" icon={<ImageIcon className="w-3.5 h-3.5 text-[#38BDF8]" />}>
      <img
        src={src}
        alt="Capture"
        className="max-w-full max-h-[480px] rounded-lg border border-[#1E293B] mx-auto bg-black"
      />
      <div className="mt-2 flex justify-center">
        <a
          href={src}
          download={`capture-${Date.now()}.jpg`}
          className="text-[11px] text-[#38BDF8] underline"
        >
          Download
        </a>
      </div>
    </Panel>
  );
}

function AudioViewer({ mimeType, base64Data }: { mimeType?: string; base64Data: string }) {
  const src = base64Data.startsWith('data:')
    ? base64Data
    : `data:${mimeType || 'audio/ogg'};base64,${base64Data}`;
  return (
    <Panel title="Audio" icon={<Mic className="w-3.5 h-3.5 text-[#C084FC]" />}>
      <audio controls className="w-full" src={src} />
    </Panel>
  );
}

function VideoViewer({ mimeType, base64Data }: { mimeType?: string; base64Data: string }) {
  const src = base64Data.startsWith('data:')
    ? base64Data
    : `data:${mimeType || 'video/mp4'};base64,${base64Data}`;
  return (
    <Panel title="Video" icon={<ImageIcon className="w-3.5 h-3.5 text-[#C084FC]" />}>
      <video controls playsInline className="max-w-full max-h-[480px] rounded-lg border border-[#1E293B] mx-auto bg-black" src={src} />
      <div className="mt-2 flex justify-center">
        <a href={src} download={`clip-${Date.now()}.mp4`} className="text-[11px] text-[#38BDF8] underline">
          Download MP4
        </a>
      </div>
    </Panel>
  );
}

function TextViewer({ text }: { text: string }) {
  return (
    <Panel title="Message" icon={<FileText className="w-3.5 h-3.5 text-[#94A3B8]" />}>
      <p className="text-[12px] text-[#E2E8F0] whitespace-pre-wrap break-words">{text}</p>
    </Panel>
  );
}

function LocationViewer({
  lat,
  lon,
  accuracy,
  extras,
}: {
  lat: number;
  lon: number;
  accuracy?: number;
  extras?: Record<string, unknown>;
}) {
  const mapUrl = `https://maps.google.com/?q=${lat},${lon}`;
  return (
    <Panel title="Location" icon={<MapPin className="w-3.5 h-3.5 text-[#22C55E]" />} tone="ok">
      <div className="grid grid-cols-2 gap-2 mb-3">
        <StatCard label="Latitude" value={lat.toFixed(6)} icon={<MapPin className="w-3 h-3" />} />
        <StatCard label="Longitude" value={lon.toFixed(6)} icon={<MapPin className="w-3 h-3" />} />
        {typeof accuracy === 'number' && (
          <StatCard label="Accuracy" value={`±${Math.round(accuracy)} m`} />
        )}
      </div>
      <a
        href={mapUrl}
        target="_blank"
        rel="noreferrer"
        className="text-[11px] text-[#38BDF8] underline"
      >
        Open in Maps
      </a>
      {extras && Object.keys(extras).length > 0 && (
        <div className="mt-3">
          <KvViewer data={extras} title="Location details" />
        </div>
      )}
    </Panel>
  );
}

function TableViewer({ rows, title }: { rows: Record<string, unknown>[]; title: string }) {
  const columns = useMemo(() => {
    const keys = new Set<string>();
    rows.slice(0, 30).forEach((r) => Object.keys(r).forEach((k) => keys.add(k)));
    // Prefer readable columns, hide huge blobs
    return Array.from(keys)
      .filter((k) => !MEDIA_KEYS.includes(k as any) && k !== 'raw' && k !== 'payload')
      .slice(0, 8);
  }, [rows]);

  return (
    <Panel
      title={`${prettyKey(title)} (${rows.length})`}
      icon={<List className="w-3.5 h-3.5 text-[#38BDF8]" />}
    >
      <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
        <table className="w-full text-[11px] text-left">
          <thead className="sticky top-0 bg-[#0B0F17]">
            <tr className="text-[#64748B] border-b border-[#1E293B]">
              {columns.map((c) => (
                <th key={c} className="py-1.5 pr-3 font-semibold whitespace-nowrap">
                  {prettyKey(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 200).map((row, i) => (
              <tr key={i} className="border-b border-[#1E293B]/60 text-[#E2E8F0]">
                {columns.map((c) => (
                  <td key={c} className="py-1.5 pr-3 max-w-[220px] truncate" title={String(row[c] ?? '')}>
                    {formatValue(row[c])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length > 200 && (
          <p className="text-[10px] text-[#64748B] mt-2">Showing first 200 of {rows.length}</p>
        )}
      </div>
    </Panel>
  );
}

function KvViewer({ data, title = 'Details' }: { data: Record<string, unknown>; title?: string }) {
  const entries = Object.entries(data).filter(
    ([k, v]) =>
      !MEDIA_KEYS.includes(k as any) &&
      v !== undefined &&
      typeof v !== 'object'
  );
  const nested = Object.entries(data).filter(
    ([k, v]) => typeof v === 'object' && v !== null && !Array.isArray(v) && !MEDIA_KEYS.includes(k as any)
  );
  const arrays = Object.entries(data).filter(([, v]) => Array.isArray(v) && (v as unknown[]).length > 0);

  const ok = data.ok === true;
  const err = data.ok === false || typeof data.error === 'string';

  return (
    <Panel
      title={title}
      icon={
        err ? (
          <XCircle className="w-3.5 h-3.5 text-[#F43F5E]" />
        ) : ok ? (
          <CheckCircle2 className="w-3.5 h-3.5 text-[#22C55E]" />
        ) : (
          <Info className="w-3.5 h-3.5 text-[#38BDF8]" />
        )
      }
      tone={err ? 'error' : ok ? 'ok' : 'default'}
    >
      {entries.length > 0 && (
        <div className="divide-y divide-[#1E293B]/80 mb-2">
          {entries.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 py-1.5 text-[11px]">
              <span className="text-[#64748B] shrink-0">{prettyKey(k)}</span>
              <span className="text-[#E2E8F0] text-right break-all">{formatValue(v)}</span>
            </div>
          ))}
        </div>
      )}
      {arrays.map(([k, v]) => (
        <div key={k} className="mt-2">
          <TableViewer rows={v as Record<string, unknown>[]} title={k} />
        </div>
      ))}
      {nested.map(([k, v]) => (
        <div key={k} className="mt-2">
          <KvViewer data={v as Record<string, unknown>} title={prettyKey(k)} />
        </div>
      ))}
    </Panel>
  );
}

/** Device-info shaped payloads → dashboard cards (reference style). */
function DeviceInfoViewer({ data }: { data: Record<string, unknown> }) {
  const model = String(data.model ?? data.device ?? data.product ?? data.manufacturer ?? 'Device');
  const manufacturer = String(data.manufacturer ?? data.brand ?? '');
  const android = String(data.android_version ?? data.os_version ?? data.release ?? data.sdk ?? '');
  const battery =
    data.battery_pct ??
    data.battery_level ??
    (data.battery as any)?.level ??
    data.battery;
  // Fractions (0–1) are scaled to percent; 0–100 values are used as-is.
  const batteryStr =
    typeof battery === 'number'
      ? `${Math.round(battery <= 1 && battery >= 0 ? battery * 100 : battery)}%`
      : battery
        ? String(battery)
        : '—';

  return (
    <div className="space-y-3">
      <Panel title="Device" icon={<Smartphone className="w-3.5 h-3.5 text-[#38BDF8]" />} tone="ok">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <StatCard label="Model" value={model} sub={manufacturer} icon={<Smartphone className="w-3 h-3" />} />
          <StatCard label="Android" value={android || '—'} icon={<Cpu className="w-3 h-3" />} />
          <StatCard label="Battery" value={batteryStr} icon={<Battery className="w-3 h-3" />} />
          <StatCard
            label="Network"
            value={String(data.network_type ?? data.network ?? data.wifi_ssid ?? data.carrier ?? '—')}
            icon={<Wifi className="w-3 h-3" />}
          />
        </div>
      </Panel>
      <KvViewer data={data} title="All device fields" />
    </div>
  );
}

function isDeviceInfoShape(obj: Record<string, unknown>): boolean {
  const keys = Object.keys(obj);
  const hits = ['model', 'manufacturer', 'android_version', 'os_version', 'sdk', 'battery', 'battery_pct', 'imei', 'serial', 'brand', 'product', 'device'].filter((k) => k in obj);
  return hits.length >= 2 || (keys.includes('ok') && hits.length >= 1);
}

function isPermissionError(errText: string): boolean {
  return (
    errText.includes('needs_permission') ||
    errText.includes('permission_denied') ||
    errText.includes('missing_') ||
    errText.includes('needs_media_projection_consent') ||
    errText.includes('missing_media_projection_consent') ||
    errText.includes('projection_consent_required') ||
    errText.includes('invalid_or_missing_token')
  );
}

/* ------------------------------------------------------------------ */
/* Public: CommandResultView                                          */
/* ------------------------------------------------------------------ */

export type CommandResultEntry = {
  device_id?: string;
  capability?: string;
  result?: unknown;
  seq?: number;
  timestamp?: string | number;
  [key: string]: unknown;
};

export function CommandResultView({ result }: { result: unknown }) {
  if (result == null) {
    return <div className="text-[11px] text-[#64748B] py-6 text-center">No result payload</div>;
  }

  const decoded = decodeResultPayload(result);

  // Media first
  if (decoded.kind === 'image' && decoded.base64Data) {
    const meta =
      typeof result === 'object' && result !== null
        ? (result as Record<string, unknown>)
        : undefined;
    return (
      <div className="space-y-3">
        <ImageViewer mimeType={decoded.mimeType} base64Data={decoded.base64Data} />
        {meta && (
          <KvViewer
            title="Capture meta"
            data={Object.fromEntries(
              Object.entries(meta).filter(([k]) => !MEDIA_KEYS.includes(k as any))
            )}
          />
        )}
      </div>
    );
  }
  if (decoded.kind === 'audio' && decoded.base64Data) {
    return <AudioViewer mimeType={decoded.mimeType} base64Data={decoded.base64Data} />;
  }
  if (decoded.kind === 'video' && decoded.base64Data) {
    return <VideoViewer mimeType={decoded.mimeType} base64Data={decoded.base64Data} />;
  }
  if (decoded.kind === 'invalid_b64') {
    return (
      <Panel title="Decode error" icon={<AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B]" />} tone="warn">
        <p className="text-[11px] text-[#FBBF24]">Could not decode base64 media payload.</p>
      </Panel>
    );
  }

  const errText =
    (typeof (result as any)?.error === 'string' && (result as any).error) ||
    (typeof (result as any)?.result?.error === 'string' && (result as any).result.error) ||
    (decoded.kind === 'text' ? decoded.textValue : '') ||
    '';

  if (typeof errText === 'string' && isPermissionError(errText)) {
    return (
      <Panel title="Permission required" icon={<AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B]" />} tone="warn">
        <p className="text-[11px] text-[#FBBF24]">
          Approve the permission or Media Projection dialog on the device, then retry.
        </p>
        {typeof (result as any)?.hint === 'string' && (
          <p className="text-[10px] text-[#94A3B8] mt-1">{(result as any).hint}</p>
        )}
      </Panel>
    );
  }

  const uiTree = extractUiTree((result as any)?.result ?? result);
  if (uiTree) {
    return (
      <Panel title={`UI tree (${uiTree.nodeCount} nodes)`} icon={<List className="w-3.5 h-3.5 text-[#38BDF8]" />}>
        <UiTreeViewer tree={uiTree.tree} nodeCount={uiTree.nodeCount} />
      </Panel>
    );
  }

  const obj =
    decoded.kind === 'json' && decoded.jsonValue && typeof decoded.jsonValue === 'object'
      ? (decoded.jsonValue as Record<string, unknown>)
      : typeof result === 'object' && result !== null
        ? (result as Record<string, unknown>)
        : null;

  if (obj) {
    const nestedMedia = extractMediaOrStructured(obj);
    if (nestedMedia.kind === 'image' && nestedMedia.base64Data) {
      return <ImageViewer mimeType={nestedMedia.mimeType} base64Data={nestedMedia.base64Data} />;
    }
    if (nestedMedia.kind === 'audio' && nestedMedia.base64Data) {
      return <AudioViewer mimeType={nestedMedia.mimeType} base64Data={nestedMedia.base64Data} />;
    }

    if (isDeviceInfoShape(obj)) {
      return <DeviceInfoViewer data={obj} />;
    }

    const lat = Number(obj.lat ?? obj.latitude);
    const lon = Number(obj.lon ?? obj.longitude ?? obj.lng);
    if (!Number.isNaN(lat) && !Number.isNaN(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      const { lat: _a, latitude: _b, lon: _c, longitude: _d, lng: _e, accuracy, ...rest } = obj as any;
      return (
        <LocationViewer
          lat={lat}
          lon={lon}
          accuracy={typeof accuracy === 'number' ? accuracy : undefined}
          extras={rest}
        />
      );
    }

    for (const key of [
      'items',
      'rows',
      'apps',
      'files',
      'contacts',
      'messages',
      'sms',
      'calls',
      'list',
      'entries',
      'modules',
      'packages',
      'recordings',
      'notifications',
      'accounts',
      'events',
      'wifi',
      'networks',
    ]) {
      const arr = obj[key];
      if (Array.isArray(arr) && arr.length > 0 && typeof arr[0] === 'object') {
        return (
          <div className="space-y-2">
            {obj.ok === false || obj.error ? <KvViewer data={{ ok: obj.ok, error: obj.error, hint: obj.hint }} title="Status" /> : null}
            <TableViewer rows={arr as Record<string, unknown>[]} title={key} />
          </div>
        );
      }
    }

    if (Array.isArray(obj) && (obj as unknown[]).length > 0 && typeof (obj as any)[0] === 'object') {
      return <TableViewer rows={obj as unknown as Record<string, unknown>[]} title="Items" />;
    }

    return <KvViewer data={obj} title="Result" />;
  }

  if (decoded.kind === 'text') {
    return <TextViewer text={decoded.textValue || ''} />;
  }

  return (
    <Panel title="Result" icon={<Shield className="w-3.5 h-3.5 text-[#64748B]" />}>
      <p className="text-[11px] text-[#94A3B8]">Could not classify payload — compact summary only (not raw JSON).</p>
      <KvViewer
        data={{
          type: typeof result,
          preview: String(result).slice(0, 240),
        }}
        title="Summary"
      />
    </Panel>
  );
}
