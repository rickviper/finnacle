import { test, expect } from '@playwright/test';
import { signupAndLogin, uniqueEmail } from './helpers';

/**
 * Preferences (theme, currency, notifications) must survive a reload, and the
 * theme must be applied by the server so there is no flash of the wrong
 * colour scheme.
 */
test.describe('User preferences', () => {
  test('theme persists across reloads', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('pref-theme'), 'password123', 'Theme User');

    await page.goto('/dashboard/settings');
    await page.waitForLoadState('domcontentloaded');

    await page.locator('button', { hasText: 'Appearance' }).first().click();
    await page.waitForTimeout(300);

    const darkCard = page
      .locator('button[type="button"]', { hasText: /^dark$/i })
      .first();
    await expect(darkCard).toBeVisible({ timeout: 15000 });
    await darkCard.click();
    // The selected card shows a check mark. Waiting for it proves the click
    // reached React: a click before hydration would silently do nothing.
    await expect(darkCard.locator('svg')).toBeVisible({ timeout: 10000 });
    await page
      .locator('button[type="submit"]', { hasText: /save appearance/i })
      .first()
      .click();
    await page.waitForTimeout(1500);

    await expect(page.locator('html')).toHaveClass(/dark/, { timeout: 10000 });

    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('html')).toHaveClass(/dark/, { timeout: 10000 });
  });

  test('theme is rendered server-side (no flash of the wrong theme)', async ({
    page,
  }) => {
    // Seed the cookie as the app would after saving the preference.
    // addCookies requires a url or a domain/path pair; match the host the
    // config's baseURL uses.
    await page.context().addCookies([
      {
        name: 'finnacle-theme',
        value: 'dark',
        domain: '127.0.0.1',
        path: '/',
      },
    ]);

    const res = await page.request.get('/dashboard');
    const html = await res.text();
    expect(html).toMatch(/<html[^>]*class="[^"]*\bdark\b/);
  });

  test('notification preferences persist', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('pref-notif'), 'password123', 'Notif User');

    await page.goto('/dashboard/settings');
    await page.waitForLoadState('domcontentloaded');

    const before = await page.request.get(
      '/api/auth/notifications'
    );
    const beforeJson = await before.json();
    const wasEnabled = beforeJson.preferences.emailNotifications;

    await page.locator('button', { hasText: 'Notifications' }).first().click();
    await page.waitForTimeout(500);

    await page.locator('button[role="switch"]').first().click();
    await page.locator('button[type="submit"]').first().click();
    await page.waitForTimeout(1500);

    const after = await page.request.get(
      '/api/auth/notifications'
    );
    const afterJson = await after.json();
    expect(afterJson.preferences.emailNotifications).toBe(!wasEnabled);
  });

  test('preferences are stored per user', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('pref-user-a'), 'password123', 'User A');

    const res = await page.request.put('/api/auth/appearance', {
      data: { theme: 'dark', currency: 'EUR', rate: 0.02 },
    });
    expect(res.ok()).toBeTruthy();

    // A different user must not see the first user's preferences.
    await signupAndLogin(page, uniqueEmail('pref-user-b'), 'password123', 'User B');
    const other = await page.request.get('/api/auth/appearance');
    const otherJson = await other.json();
    expect(otherJson.preferences.currency).toBe('INR');
    expect(otherJson.preferences.theme).toBe('system');
  });

  test('the preferred currency is used to format money', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('pref-currency'), 'password123', 'Currency User');

    await page.request.put('/api/auth/appearance', {
      data: { theme: 'system', currency: 'EUR', rate: 0.02 },
    });

    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');

    // The stat cards are rendered in the user's currency, not the default.
    const totalBalance = page.locator('[data-testid="stat-value-Total Balance"]');
    await expect(totalBalance).toBeVisible({ timeout: 15000 });
    await expect(totalBalance).toContainText('€');
    await expect(totalBalance).not.toContainText('$');
  });
});
