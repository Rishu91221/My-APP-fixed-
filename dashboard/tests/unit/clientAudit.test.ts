import { describe, it, expect } from 'vitest';
import { clientAudit, getClientAuditBuffer } from '@/lib/clientAudit';

describe('clientAudit F-11', () => {
  it('records actions in order', () => {
    const n = getClientAuditBuffer().length;
    clientAudit('test.one', 't1');
    clientAudit('test.two', 't2', { x: 1 });
    const buf = getClientAuditBuffer();
    expect(buf.length).toBe(n + 2);
    expect(buf.at(-1)?.action).toBe('test.two');
    expect(buf.at(-1)?.detail).toEqual({ x: 1 });
  });
});
