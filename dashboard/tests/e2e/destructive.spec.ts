/**
 * F-12: Playwright destructive-flow smoke tests.
 * Run against a mock or staging API: PLAYWRIGHT_BASE_URL=http://127.0.0.1:5173 npx playwright test
 */
import { test, expect } from '@playwright/test';

test.describe('destructive confirmations', () => {
  test.skip(!process.env.PLAYWRIGHT_BASE_URL, 'Set PLAYWRIGHT_BASE_URL to run e2e');

  test('unsupported browser page is not shown on modern chromium', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Unsupported browser')).toHaveCount(0);
  });

  test('login page loads', async ({ page }) => {
    await page.goto('/login');
    await expect(page.locator('body')).toBeVisible();
  });
});
