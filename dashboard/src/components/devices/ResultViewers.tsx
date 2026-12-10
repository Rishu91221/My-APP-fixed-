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
} from 'lucide-react';

/* ------------------------------------------------------------------ */
/* Shared decoding                                                    */
/* ------------------------------------------------------------------ */

export type DecodedPayload = {
  kind: 'image' | 'audio' | 'json' | 'text' | 'invalid_b64';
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

export function extractMediaOrStructured(value: unknown, fallbackMime?: string): DecodedPayload {
  if (value === null || value === undefined) return { kind: 'text', textValue: '' };

  if (typeof value === 'string') {
    const trimmed = value.trim();
    const lowerMime = (fallbackMime || '').toLowerCase();
    if (lowerMime.startsWith('image/')) return { kind: 'image', mimeType: lowerMime, base64Data: trimmed };
    if (lowerMime.startsWith('audio/')) return { kind: 'audio', mimeType: lowerMime, base64Data: trimmed };
    if (trimmed.startsWith('data:image/')) {
      const mimePart = trimmed.slice(5, trimmed.indexOf(';')) || 'image/jpeg';
      return { kind: 'image', mimeType: mimePart, base64Data: trimmed };
    }
    if (trimmed.startsWith('data:audio/')) {
      const mimePart = trimmed.slice(5, trimmed.indexOf(';')) || 'audio/ogg; codecs=opus';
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
    if (dataB64) return extractMediaOrStructured(dataB64, typeof record.mime_type === 'string' ? record.mime_type : fallbackMime);
    return { kind: 'json', jsonValue: record };
  }

  return { kind: 'text', textValue: String(value) };
}

export function decodeResultPayload(entry: any, fallbackMime?: string): DecodedPayload {
  if (!entry) return { kind: 'text', textValue: '' };

  const hasMediaField =
    typeof entry.jpeg_b64 === 'string' ||
    typeof entry.png_b64 === 'string' ||
    typeof entry.image_b64 === 'string' ||
    typeof entry.audio_b64 === 'string' ||
    typeof entry.ogg_b64 === 'string' ||
    typeof entry.data_b64 === 'string' ||
    (typeof entry.result === 'object' && entry.result !== null);

  if (hasMediaField || typeof entry === 'object') {
    const nested = entry.result ?? entry.output ?? entry.payload_result ?? entry;
    const top = extractMediaOrStructured(nested, fallbackMime || entry.mime_type);
    if (top.kind !== 'json' || top.jsonValue !== nested) return top;
    // try entry itself
    const self = extractMediaOrStructured(entry, fallbackMime);
    if (self.kind === 'image' || self.kind === 'audio') return self;
    return top.kind === 'json' ? top : self;
  }

  if (typeof entry === 'string') return extractMediaOrStructured(entry, fallbackMime);
  return { kind: 'json', jsonValue: entry };
}

/* ------------------------------------------------------------------ */
/* Dedicated viewers                                                  */
/* ------------------------------------------------------------------ */

function Panel({
  title,
  icon,
  children,
  tone = 'default',
}: {
  title: string;
  icon?: ReactNode;
  children: ReactNode;
  tone?: 'default' | 'ok' | 'error' | 'warn';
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
      <div className="px-3 py-2 flex items-center gap-2 text-[11px] font-semibold text-[#94A3B8] border-b border-[#1E293B] bg-[#131B2A]">
        {icon}
        {title}
      </div>
      <div className="p-3">{children}</div>
    </div>
  );
}

function ImageViewer({ mimeType, base64Data }: { mimeType?: string; base64Data: string }) {
  const src = base64Data.startsWith('data:')
    ? base64Data
    : `data:${mimeType || 'image/jpeg'};base64,${base64Data}`;
  return (
    <Panel title="Image" icon={<ImageIcon className="w-3.5 h-3.5 text-[#38BDF8]" />}>
      <img
        src={src}
        alt="Capture"
        className="max-w-full max-h-[420px] rounded-lg border border-[#1E293B] mx-auto bg-[#000]"
      />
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

function KvViewer({ data, title = 'Details' }: { data: Record<string, unknown>; title?: string }) {
  const entries = Object.entries(data).filter(([k]) => !['jpeg_b64', 'png_b64', 'image_b64', 'audio_b64', 'ogg_b64', 'opus_b64', 'data_b64'].includes(k));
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
      <div className="divide-y divide-[#1E293B]/80">
        {entries.map(([k, v]) => {
          let display: string;
          if (v === null || v === undefined) display = '—';
          else if (typeof v === 'boolean') display = v ? 'true' : 'false';
          else if (Array.isArray(v)) display = v.length <= 8 ? v.map(String).join(', ') : `${v.length} items`;
          else if (typeof v === 'object') display = JSON.stringify(v);
          else display = String(v);

          const isOk = k === 'ok' && v === true;
          const isErr = (k === 'ok' && v === false) || k === 'error';

          return (
            <div key={k} className="flex items-start justify-between gap-3 py-1.5 text-[11px]">
              <span className="text-[#64748B] shrink-0 font-medium">{k.replace(/_/g, ' ')}</span>
              <span
                className={`text-right break-all ${
                  isOk ? 'text-[#22C55E]' : isErr ? 'text-[#F43F5E]' : 'text-[#E2E8F0]'
                }`}
              >
                {display.length > 240 ? display.slice(0, 240) + '…' : display}
              </span>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function TableViewer({ rows, title }: { rows: Record<string, unknown>[]; title: string }) {
  const cols = useMemo(() => {
    const keys = new Set<string>();
    rows.slice(0, 30).forEach((r) => Object.keys(r).forEach((k) => keys.add(k)));
    return Array.from(keys).slice(0, 8);
  }, [rows]);

  return (
    <Panel title={`${title} (${rows.length})`} icon={<List className="w-3.5 h-3.5 text-[#38BDF8]" />}>
      <div className="max-h-72 overflow-auto">
        <table className="w-full text-[10px] text-left">
          <thead className="text-[#64748B] sticky top-0 bg-[#0B0F17]">
            <tr>
              {cols.map((c) => (
                <th key={c} className="px-2 py-1 font-medium whitespace-nowrap">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E293B]">
            {rows.slice(0, 100).map((row, idx) => (
              <tr key={idx} className="hover:bg-[#1A253A]/50">
                {cols.map((c) => (
                  <td key={c} className="px-2 py-1 text-[#E2E8F0] max-w-[160px] truncate" title={String(row[c] ?? '')}>
                    {String(row[c] ?? '')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function LocationViewer({ lat, lon, accuracy, extras }: { lat: number; lon: number; accuracy?: number; extras?: Record<string, unknown> }) {
  const mapUrl = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`;
  return (
    <Panel title="Location" icon={<MapPin className="w-3.5 h-3.5 text-[#22C55E]" />} tone="ok">
      <div className="space-y-2 text-[11px]">
        <div className="grid grid-cols-2 gap-2">
          <div className="p-2 rounded-lg bg-[#131B2A] border border-[#1E293B]">
            <div className="text-[#64748B]">Latitude</div>
            <div className="text-[#E2E8F0] font-mono">{lat}</div>
          </div>
          <div className="p-2 rounded-lg bg-[#131B2A] border border-[#1E293B]">
            <div className="text-[#64748B]">Longitude</div>
            <div className="text-[#E2E8F0] font-mono">{lon}</div>
          </div>
        </div>
        {accuracy != null && (
          <div className="text-[#94A3B8]">Accuracy: ±{accuracy}m</div>
        )}
        <a
          href={mapUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex text-[#38BDF8] hover:underline"
        >
          Open in OpenStreetMap
        </a>
        {extras && Object.keys(extras).length > 0 && (
          <KvViewer data={extras} title="Location metadata" />
        )}
      </div>
    </Panel>
  );
}

function TextViewer({ text }: { text: string }) {
  return (
    <Panel title="Text" icon={<FileText className="w-3.5 h-3.5 text-[#94A3B8]" />}>
      <pre className="text-[11px] text-[#E2E8F0] whitespace-pre-wrap break-words max-h-64 overflow-auto">
        {text || '—'}
      </pre>
    </Panel>
  );
}

/**
 * Master result renderer — never shows raw JSON as the primary operator surface.
 * Chooses the best dedicated viewer for the payload shape.
 */
export function CommandResultView({ result }: { result: unknown }) {
  if (result == null) {
    return (
      <div className="text-[11px] text-[#64748B] py-6 text-center">No result payload</div>
    );
  }

  const decoded = decodeResultPayload(result);

  // Media first
  if (decoded.kind === 'image' && decoded.base64Data) {
    return <ImageViewer mimeType={decoded.mimeType} base64Data={decoded.base64Data} />;
  }
  if (decoded.kind === 'audio' && decoded.base64Data) {
    return <AudioViewer mimeType={decoded.mimeType} base64Data={decoded.base64Data} />;
  }
  if (decoded.kind === 'invalid_b64') {
    return (
      <Panel title="Decode error" icon={<AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B]" />} tone="warn">
        <p className="text-[11px] text-[#FBBF24]">Could not decode base64 media payload.</p>
      </Panel>
    );
  }

  // Consent / projection messaging
  const errText =
    (typeof (result as any)?.error === 'string' && (result as any).error) ||
    (typeof (result as any)?.result?.error === 'string' && (result as any).result.error) ||
    (decoded.kind === 'text' ? decoded.textValue : '') ||
    '';
  if (
    typeof errText === 'string' &&
    (errText.includes('missing_media_projection_consent') || errText.includes('projection_consent_required'))
  ) {
    return (
      <Panel title="Permission required" icon={<AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B]" />} tone="warn">
        <p className="text-[11px] text-[#FBBF24]">
          Media projection consent is required on the device. Approve the system dialog on the phone, then retry.
        </p>
      </Panel>
    );
  }

  // UI tree
  const uiTree = extractUiTree((result as any)?.result ?? result);
  if (uiTree) {
    return (
      <Panel title={`UI tree (${uiTree.nodeCount} nodes)`} icon={<List className="w-3.5 h-3.5 text-[#38BDF8]" />}>
        <UiTreeViewer tree={uiTree.tree} nodeCount={uiTree.nodeCount} />
      </Panel>
    );
  }

  // Structured object heuristics
  const obj =
    decoded.kind === 'json' && decoded.jsonValue && typeof decoded.jsonValue === 'object'
      ? (decoded.jsonValue as Record<string, unknown>)
      : typeof result === 'object' && result !== null
        ? (result as Record<string, unknown>)
        : null;

  if (obj) {
    // Nested media inside json
    const nestedMedia = extractMediaOrStructured(obj);
    if (nestedMedia.kind === 'image' && nestedMedia.base64Data) {
      return <ImageViewer mimeType={nestedMedia.mimeType} base64Data={nestedMedia.base64Data} />;
    }
    if (nestedMedia.kind === 'audio' && nestedMedia.base64Data) {
      return <AudioViewer mimeType={nestedMedia.mimeType} base64Data={nestedMedia.base64Data} />;
    }

    // Location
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

    // Array of objects → table
    for (const key of ['items', 'rows', 'apps', 'files', 'contacts', 'messages', 'sms', 'calls', 'list', 'entries', 'modules', 'packages']) {
      const arr = obj[key];
      if (Array.isArray(arr) && arr.length > 0 && typeof arr[0] === 'object') {
        return <TableViewer rows={arr as Record<string, unknown>[]} title={key} />;
      }
    }
    if (Array.isArray(obj) && (obj as unknown[]).length > 0 && typeof (obj as any)[0] === 'object') {
      return <TableViewer rows={obj as unknown as Record<string, unknown>[]} title="Items" />;
    }

    // Flat / semi-flat object → KV card
    return <KvViewer data={obj} title="Result" />;
  }

  if (decoded.kind === 'text') {
    return <TextViewer text={decoded.textValue || ''} />;
  }

  // Last resort: still structured, not a giant dump
  return (
    <Panel title="Result" icon={<Info className="w-3.5 h-3.5 text-[#64748B]" />}>
      <p className="text-[11px] text-[#94A3B8]">
        Received a payload that could not be classified. Showing compact summary only.
      </p>
      <KvViewer
        data={{
          type: typeof result,
          preview: String(result).slice(0, 300),
        }}
        title="Summary"
      />
    </Panel>
  );
}
