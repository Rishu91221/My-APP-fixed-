import { useEffect, useMemo } from 'react';

interface LootMediaViewerProps {
  dataB64: string;
  mimeType?: string;
  filename?: string;
  kind?: string;
}

function normalizeBase64(input: string): string {
  const withoutPrefix =
    input.includes(',') && input.trim().startsWith('data:')
      ? input.split(',', 2)[1]
      : input;
  return withoutPrefix.replace(/\s+/g, '');
}

function base64ToBlob(b64: string, mime: string): Blob | null {
  try {
    const binary = atob(b64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

function sniffMimeFromB64(cleanedB64: string, filename?: string, kind?: string, mimeType?: string): string {
  if (mimeType && mimeType.trim() && mimeType !== 'application/octet-stream') {
    return mimeType.trim();
  }

  const lowerName = (filename || '').toLowerCase();
  if (lowerName.endsWith('.mp4')) return 'video/mp4';
  if (lowerName.endsWith('.webm')) return 'video/webm';
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  if (lowerName.endsWith('.gif')) return 'image/gif';
  if (lowerName.endsWith('.ogg') || lowerName.endsWith('.opus')) return 'audio/ogg';
  if (lowerName.endsWith('.mp3')) return 'audio/mpeg';
  if (lowerName.endsWith('.wav')) return 'audio/wav';
  if (lowerName.endsWith('.json')) return 'application/json';

  const k = (kind || '').toLowerCase();
  if (k.includes('image') || k.includes('screenshot') || k.includes('camera') || k.includes('screen')) {
    // Prefer magic bytes below; this is only a soft hint.
  }
  if (k.includes('audio') || k.includes('mic') || k.includes('voice')) {
    return 'audio/ogg';
  }
  if (k.includes('video')) return 'video/mp4';

  if (cleanedB64.startsWith('/9j/')) return 'image/jpeg';
  if (cleanedB64.startsWith('iVBOR')) return 'image/png';
  if (cleanedB64.startsWith('R0lGOD')) return 'image/gif';
  if (cleanedB64.startsWith('UklGR')) return 'image/webp'; // RIFF....WEBP often; close enough for attempt
  if (cleanedB64.startsWith('T2dnUw')) return 'audio/ogg'; // OggS
  if (cleanedB64.startsWith('SUQz')) return 'audio/mpeg';
  if (cleanedB64.startsWith('//u') || cleanedB64.startsWith('//U')) return 'audio/mpeg';

  return 'application/octet-stream';
}

/** If payload is JSON wrapping media fields, pull the inner base64 out. */
function unwrapEmbeddedMedia(cleanedB64: string): { b64: string; mime?: string; filename?: string } | null {
  try {
    const text = atob(cleanedB64);
    if (!text.trim().startsWith('{') && !text.trim().startsWith('[')) return null;
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const candidates: Array<{ key: string; mime: string }> = [
      { key: 'jpeg_b64', mime: 'image/jpeg' },
      { key: 'png_b64', mime: 'image/png' },
      { key: 'image_b64', mime: 'image/jpeg' },
      { key: 'audio_b64', mime: 'audio/ogg' },
      { key: 'ogg_b64', mime: 'audio/ogg' },
      { key: 'opus_b64', mime: 'audio/ogg' },
      { key: 'data_b64', mime: 'application/octet-stream' },
    ];
    for (const c of candidates) {
      const v = parsed[c.key];
      if (typeof v === 'string' && v.length > 32) {
        const mime =
          typeof parsed.mime_type === 'string' && parsed.mime_type
            ? String(parsed.mime_type)
            : c.mime;
        return { b64: normalizeBase64(v), mime };
      }
    }
    // Nested result object
    const nested = parsed.result;
    if (nested && typeof nested === 'object') {
      const n = nested as Record<string, unknown>;
      for (const c of candidates) {
        const v = n[c.key];
        if (typeof v === 'string' && v.length > 32) {
          const mime =
            typeof n.mime_type === 'string' && n.mime_type ? String(n.mime_type) : c.mime;
          return { b64: normalizeBase64(v), mime };
        }
      }
    }
  } catch {
    // not JSON-wrapped
  }
  return null;
}

export function LootMediaViewer({ dataB64, mimeType, filename, kind }: LootMediaViewerProps) {
  const cleanedB64 = useMemo(() => normalizeBase64(dataB64 || ''), [dataB64]);

  const unwrapped = useMemo(() => unwrapEmbeddedMedia(cleanedB64), [cleanedB64]);
  const effectiveB64 = unwrapped?.b64 ?? cleanedB64;
  const effectiveMimeHint = unwrapped?.mime ?? mimeType;

  const resolvedMime = useMemo(
    () => sniffMimeFromB64(effectiveB64, filename, kind, effectiveMimeHint),
    [effectiveB64, filename, kind, effectiveMimeHint]
  );

  const isMedia =
    resolvedMime.startsWith('image/') ||
    resolvedMime.startsWith('audio/') ||
    resolvedMime.startsWith('video/');

  const mediaUrl = useMemo(() => {
    if (!isMedia || !effectiveB64) return null;
    const blob = base64ToBlob(effectiveB64, resolvedMime);
    if (!blob) return null;
    return URL.createObjectURL(blob);
  }, [isMedia, effectiveB64, resolvedMime]);

  useEffect(() => {
    return () => {
      if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    };
  }, [mediaUrl]);

  if (!cleanedB64) {
    return (
      <div className="p-4 bg-[#0B0F17] rounded-lg border border-[#1E293B] text-xs text-[#94A3B8]">
        Empty payload.
      </div>
    );
  }

  if (resolvedMime.startsWith('image/')) {
    if (!mediaUrl) {
      return (
        <div className="p-4 bg-[#0B0F17] rounded-lg border border-[#1E293B] text-xs text-[#F43F5E]">
          Invalid Base64 image data.
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-2">
        <div className="flex justify-center items-center bg-[#0B0F17] rounded-lg p-2 border border-[#1E293B]">
          <img
            src={mediaUrl}
            alt={filename || 'Decrypted Image'}
            className="max-h-[60vh] object-contain rounded"
          />
        </div>
        <div className="text-[10px] text-[#64748B]">
          {resolvedMime}
          {unwrapped ? ' · unwrapped from JSON envelope' : ''}
        </div>
      </div>
    );
  }

  if (resolvedMime.startsWith('audio/')) {
    if (!mediaUrl) {
      return (
        <div className="p-4 bg-[#0B0F17] rounded-lg border border-[#1E293B] text-xs text-[#F43F5E]">
          Invalid Base64 audio data.
        </div>
      );
    }
    return (
      <div className="p-4 bg-[#0B0F17] rounded-lg border border-[#1E293B] space-y-2">
        <div className="text-xs text-[#94A3B8]">Audio Payload · {resolvedMime}</div>
        <audio key={mediaUrl} controls src={mediaUrl} className="w-full">
          Your browser does not support the audio element.
        </audio>
      </div>
    );
  }

  if (resolvedMime.startsWith('video/')) {
    if (!mediaUrl) {
      return (
        <div className="p-4 bg-[#0B0F17] rounded-lg border border-[#1E293B] text-xs text-[#F43F5E]">
          Invalid Base64 video data.
        </div>
      );
    }
    return (
      <div className="flex justify-center items-center bg-[#0B0F17] rounded-lg p-2 border border-[#1E293B]">
        <video key={mediaUrl} controls src={mediaUrl} className="max-h-[60vh] max-w-full rounded">
          Your browser does not support the video tag.
        </video>
      </div>
    );
  }

  // Text / JSON fallback
  let decodedText = '';
  try {
    decodedText = atob(cleanedB64);
  } catch {
    return (
      <div className="p-4 bg-[#0B0F17] rounded-lg border border-[#1E293B] text-xs text-[#F43F5E]">
        Failed to decode Base64 payload.
      </div>
    );
  }

  try {
    const parsedJson = JSON.parse(decodedText);
    return (
      <pre className="p-4 bg-[#0B0F17] rounded-lg border border-[#1E293B] text-xs text-[#38BDF8] overflow-auto max-h-[60vh]">
        {JSON.stringify(parsedJson, null, 2)}
      </pre>
    );
  } catch {
    // Avoid dumping huge binary-looking strings as "raw characters"
    const looksBinary = /[\x00-\x08\x0e-\x1f]/.test(decodedText.slice(0, 200));
    if (looksBinary || decodedText.length > 20_000) {
      return (
        <div className="p-4 bg-[#0B0F17] rounded-lg border border-[#1E293B] text-xs text-[#94A3B8] space-y-1">
          <div>Binary payload ({decodedText.length.toLocaleString()} bytes) — not displayed as text.</div>
          <div className="text-[#64748B]">
            MIME guessed as {resolvedMime}. Use Download Full if the viewer cannot render this type.
          </div>
        </div>
      );
    }
    return (
      <pre className="p-4 bg-[#0B0F17] rounded-lg border border-[#1E293B] text-xs text-[#F1F5F9] overflow-auto max-h-[60vh] whitespace-pre-wrap break-all">
        {decodedText}
      </pre>
    );
  }
}
