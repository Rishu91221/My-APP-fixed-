/** F-11: local correlation log for operator mutations (also mirrored to console in dev). */
export type ClientAuditEvent = {
  ts: string;
  action: string;
  target?: string;
  detail?: Record<string, unknown>;
};

const MAX = 200;
const buffer: ClientAuditEvent[] = [];

export function clientAudit(
  action: string,
  target?: string,
  detail?: Record<string, unknown>,
): void {
  const evt: ClientAuditEvent = {
    ts: new Date().toISOString(),
    action,
    target,
    detail,
  };
  buffer.push(evt);
  if (buffer.length > MAX) buffer.shift();
  if (import.meta.env.DEV) {
    // eslint-disable-next-line no-console
    console.info('[client-audit]', evt);
  }
  try {
    window.dispatchEvent(new CustomEvent('platform:client-audit', { detail: evt }));
  } catch {
    // ignore
  }
}

export function getClientAuditBuffer(): readonly ClientAuditEvent[] {
  return buffer;
}
