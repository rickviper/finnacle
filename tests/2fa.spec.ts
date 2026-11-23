import { test, expect } from '@playwright/test';
import { generateTotpCode, signOut, signupAndLogin, uniqueEmail } from './helpers';

test.describe('Two-factor authentication', () => {
  test('enable 2FA, sign out, and sign back in with a TOTP code', async ({
    page,
  }) => {
    const email = uniqueEmail('twofactor-full');
    await signupAndLogin(page, email, 'password123', '2FA Full User');

    // Enable 2FA through the API: start setup, confirm with a valid code.
    const setupRes = await page.request.post('/api/auth/2fa/setup');
    expect(setupRes.ok()).toBeTruthy();
    const { secret } = await setupRes.json();

    const confirmRes = await page.request.post('/api/auth/2fa/confirm', {
      data: { code: generateTotpCode(secret) },
    });
    expect(confirmRes.ok()).toBeTruthy();
    const confirmed = await confirmRes.json();
    expect(confirmed.recoveryCodes).toHaveLength(10);

    // Status now reports enabled.
    const statusRes = await page.request.get('/api/auth/2fa/status');
    const status = await statusRes.json();
    expect(status.enabled).toBe(true);

    // Sign out and sign back in through the UI.
    await signOut(page);

    // Abandoning nothing: with 2FA enabled a wrong code is rejected with the
    // dedicated message.
    await page.goto('/auth/signin');
    await page.fill('input[id="email"]', email);
    await page.fill('input[id="password"]', 'password123');
    await page.click('button[type="submit"]');

    // The challenge reveals the code field.
    const codeInput = page.locator('[data-testid="twofactor-code"]');
    await expect(codeInput).toBeVisible({ timeout: 15000 });

    await codeInput.fill('000000');
    await page.click('button[type="submit"]');
    await expect(page.locator('[data-testid="signin-error"]')).toContainText(
      'Invalid authentication code',
      { timeout: 15000 }
    );

    // A correct code completes the sign-in.
    await codeInput.fill(generateTotpCode(secret));
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/.*dashboard/, { timeout: 30000 });
  });

  test('a confirmed 2FA account rejects a wrong password without revealing the 2FA step', async ({
    page,
  }) => {
    const email = uniqueEmail('twofactor-wrongpw');
    await signupAndLogin(page, email, 'password123', '2FA Wrong PW User');

    const setupRes = await page.request.post('/api/auth/2fa/setup');
    expect(setupRes.ok()).toBeTruthy();
    const { secret } = await setupRes.json();
    const confirmRes = await page.request.post('/api/auth/2fa/confirm', {
      data: { code: generateTotpCode(secret) },
    });
    expect(confirmRes.ok()).toBeTruthy();

    await signOut(page);
    await page.goto('/auth/signin');
    await page.fill('input[id="email"]', email);
    await page.fill('input[id="password"]', 'wrongPassword999');
    await page.click('button[type="submit"]');

    await expect(page.locator('[data-testid="signin-error"]')).toContainText(
      'Invalid email or password',
      { timeout: 15000 }
    );
    // The code field must not appear: the password step failed first.
    await expect(page.locator('[data-testid="twofactor-code"]')).toHaveCount(0);
  });

  test('abandoning setup does not lock the user out', async ({ page }) => {
    const email = uniqueEmail('twofactor-abandon');
    await signupAndLogin(page, email, 'password123', '2FA Abandon User');

    // Start setup but never confirm it.
    const setupRes = await page.request.post('/api/auth/2fa/setup');
    expect(setupRes.ok()).toBeTruthy();

    // Status reports pending, not enabled.
    const status = await (await page.request.get('/api/auth/2fa/status')).json();
    expect(status.enabled).toBe(false);
    expect(status.pending).toBe(true);

    // Signing out and back in needs no code.
    await signOut(page);
    await page.goto('/auth/signin');
    await page.fill('input[id="email"]', email);
    await page.fill('input[id="password"]', 'password123');
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/.*dashboard/, { timeout: 30000 });
  });

  test('the settings page can disable 2FA with password and code', async ({
    page,
  }) => {
    const email = uniqueEmail('twofactor-disable');
    await signupAndLogin(page, email, 'password123', '2FA Disable User');

    const setupRes = await page.request.post('/api/auth/2fa/setup');
    expect(setupRes.ok()).toBeTruthy();
    const { secret } = await setupRes.json();
    const confirmRes = await page.request.post('/api/auth/2fa/confirm', {
      data: { code: generateTotpCode(secret) },
    });
    expect(confirmRes.ok()).toBeTruthy();

    await page.goto('/dashboard/settings');

    // Open the Security tab.
    await page.click('button:has-text("Security")');
    await expect(page.locator('[data-testid="security-settings"]')).toBeVisible({
      timeout: 15000,
    });
    await expect(page.locator('[data-testid="twofactor-enabled"]')).toBeVisible();

    await page.click('[data-testid="twofactor-disable-toggle"]');
    await page.fill('#disable-password', 'password123');
    await page.fill('#disable-code', generateTotpCode(secret));
    await page.click('[data-testid="twofactor-disable-button"]');

    // Wait for the UI to flip back to the "not enabled" state before
    // dropping the session cookies - clearing them too early aborts the
    // disable request mid-flight.
    await expect(page.locator('[data-testid="twofactor-setup-button"]')).toBeVisible({
      timeout: 15000,
    });

    // Signing in again works without a code.
    await signOut(page);
    await page.goto('/auth/signin');
    await page.fill('input[id="email"]', email);
    await page.fill('input[id="password"]', 'password123');
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/.*dashboard/, { timeout: 30000 });

    const status = await (await page.request.get('/api/auth/2fa/status')).json();
    expect(status.enabled).toBe(false);
  });
});
