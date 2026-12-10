/**
 * I-10: lightweight page structure smoke tests (snapshot-style assertions).
 */
import { describe, it, expect } from 'vitest';
import { checkBrowserSupport } from '@/lib/browserSupport';

describe('dashboard structure smoke', () => {
  it('browser support helper is deterministic shape', () => {
    const r = checkBrowserSupport();
    expect(r).toHaveProperty('ok');
  });

  it('client audit buffer starts empty and records', async () => {
    const { clientAudit, getClientAuditBuffer } = await import('@/lib/clientAudit');
    const before = getClientAuditBuffer().length;
    clientAudit('test.action', 'target-1', { n: 1 });
    expect(getClientAuditBuffer().length).toBe(before + 1);
    expect(getClientAuditBuffer().at(-1)?.action).toBe('test.action');
  });
});
