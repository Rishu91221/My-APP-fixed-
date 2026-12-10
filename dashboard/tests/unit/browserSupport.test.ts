import { describe, it, expect } from 'vitest';
import { checkBrowserSupport } from '@/lib/browserSupport';

describe('browserSupport F-15', () => {
  it('passes in jsdom with crypto polyfill or reports cleanly', () => {
    const result = checkBrowserSupport();
    // jsdom may lack subtle — either ok or structured failure
    expect(result).toHaveProperty('ok');
    if (!result.ok) {
      expect(result.reason.length).toBeGreaterThan(5);
    }
  });
});
