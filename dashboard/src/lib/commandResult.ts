import type { CommandResultPayload } from '@/types/stream';

/** Decodes a base64 plaintext command result. Returns null for anything that is not a task result. */
export function decodeCommandResult(dataB64: string): CommandResultPayload | null {
  try {
    const bytes = Uint8Array.from(atob(dataB64), (c) => c.charCodeAt(0));
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.task_id !== 'string') return null;
    return {
      task_id: obj.task_id,
      capability: typeof obj.capability === 'string' ? obj.capability : 'unknown',
      ok: obj.ok === true,
      result: obj.result,
      error: typeof obj.error === 'string' ? obj.error : undefined,
    };
  } catch {
    return null;
  }
}
