import { test, expect } from '@playwright/test';

test.describe('Operator Dashboard E2E Flow', () => {
  test('authenticates operator, navigates operational views, and signs out', async ({ page }) => {
    await page.route('**/api/v1/auth/login', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          token: 'e2e-session-token',
          user: { id: 'op-1', username: 'operator', role: 'admin' },
        }),
      });
    });

    await page.route('**/api/v1/devices**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          devices: [
            {
              id: 'dev-01',
              label: 'edge-node-01',
              platform: 'android',
              status: 'online',
              last_seen_at: new Date().toISOString(),
            },
          ],
        }),
      });
    });

    await page.route('**/api/v1/tasks**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ tasks: [] }),
      });
    });

    await page.route('**/api/v1/audit**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ entries: [] }),
      });
    });

    await page.route('**/api/v1/deadman/status**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ armed: false, threshold: 3, total_shares: 5 }),
      });
    });

    // Test-only WebAuthn authenticator. Never used by production builds.
    await page.addInitScript(() => {
      Object.defineProperty(
        PublicKeyCredential,
        'isUserVerifyingPlatformAuthenticatorAvailable',
        { configurable: true, value: async () => true }
      );

      Object.defineProperty(navigator.credentials, 'create', {
        configurable: true,
        value: async () => ({
          rawId: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer,
          getClientExtensionResults: () => ({
            prf: { enabled: true },
          }),
        }),
      });
    });

    await page.goto('/login');
    await page.locator('input[type="text"]').fill('operator');
    await page.locator('input[type="password"]').fill('OperatorPass123!');
    await page.getByRole('button', { name: /sign in/i }).click();

    const biometricPrompt = page.getByRole('dialog', { name: /enable biometric unlock/i });
    if (await biometricPrompt.isVisible({ timeout: 5000 }).catch(() => false)) {
      await biometricPrompt.getByRole('button', { name: /continue with biometrics/i }).click();
    }

    await expect(page).toHaveURL(/\/$/);

    await page.getByRole('link', { name: /devices/i }).click();
    await expect(page).toHaveURL(/\/devices/);
    await expect(page.getByText('edge-node-01')).toBeVisible();

    await page.getByRole('link', { name: /tasks/i }).click();
    await expect(page).toHaveURL(/\/tasks/);

    await page.getByRole('link', { name: /audit/i }).click();
    await expect(page).toHaveURL(/\/audit/);

    await page.getByRole('button', { name: /sign out/i }).click();
    await expect(page).toHaveURL(/\/login/);
  });
});
