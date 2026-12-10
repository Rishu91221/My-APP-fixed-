import { test, expect } from '@playwright/test';

/**
 * Functional browser checks. Requires:
 *   PLAYWRIGHT_BASE_URL=http://127.0.0.1:5173 npx playwright test tests/e2e/functional.spec.ts
 */
test.describe('operator console functional', () => {
  test.skip(!process.env.PLAYWRIGHT_BASE_URL, 'Set PLAYWRIGHT_BASE_URL');

  test('app shell mounts without unsupported-browser page', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Unsupported browser')).toHaveCount(0);
  });

  test('login route reachable', async ({ page }) => {
    await page.goto('/login');
    await expect(page.locator('body')).toBeVisible();
  });
});
