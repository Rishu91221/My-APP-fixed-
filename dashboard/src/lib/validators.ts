export function isNonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function isValidEmail(email: string): boolean {
  if (!isNonEmpty(email)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function parseJsonSafe<T = unknown>(
  raw: string
): { ok: true; value: T } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(raw) as T;
    return { ok: true, value: parsed };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid JSON syntax',
    };
  }
}

export function isValidJson(raw: string): boolean {
  return parseJsonSafe(raw).ok;
}

export function clampInt(value: number, min: number, max: number, fallback = min): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

/** Lightweight runtime shape checks for API boundaries (not full zod). */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function requireStringField(
  obj: Record<string, unknown>,
  key: string
): string | null {
  const v = obj[key];
  return typeof v === 'string' && v.trim().length > 0 ? v : null;
}

export function requireUuidField(
  obj: Record<string, unknown>,
  key: string
): string | null {
  const v = requireStringField(obj, key);
  if (!v) return null;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)
    ? v
    : null;
}

/**
 * Validate a list response envelope used across list endpoints.
 * Accepts either a bare array or { items | devices | requests | ...: T[] }.
 */
export function unwrapListPayload<T>(
  data: unknown,
  keys: string[] = ['items', 'devices', 'requests', 'entries', 'artifacts', 'loot', 'tenants', 'geofences']
): T[] {
  if (Array.isArray(data)) return data as T[];
  if (!isRecord(data)) return [];
  for (const k of keys) {
    const v = data[k];
    if (Array.isArray(v)) return v as T[];
  }
  return [];
}
