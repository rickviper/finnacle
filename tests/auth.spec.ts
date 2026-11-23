import { test, expect } from '@playwright/test';
import { uniqueEmail, signupAndLogin } from './helpers';

test.describe('Authentication Flow', () => {
  test('signup and login flow', async ({ page }) => {
    const testEmail = uniqueEmail('playwright');
    await signupAndLogin(page, testEmail, 'password123', 'Test Playwright');
  });

  test('protected routes redirect to signin when not authenticated', async ({ page }) => {
    // Try to access dashboard without login
    await page.goto('/dashboard');

    // Should redirect to signin with callbackUrl
    await expect(page).toHaveURL(/.*auth\/signin/);
  });

  test('the server rejects protected pages, not just the client', async ({ page }) => {
    // The redirect has to happen in the middleware, otherwise the dashboard
    // HTML (and any data it embeds) is served to anonymous visitors.
    for (const path of [
      '/dashboard',
      '/dashboard/transactions',
      '/dashboard/accounts',
      '/dashboard/settings',
      '/dashboard/rules',
    ]) {
      const response = await page.request.get(`${path}`, {
        maxRedirects: 0,
      });
      expect(response.status(), `${path} must not be served anonymously`).toBe(302);
      expect(response.headers()['location']).toContain('/auth/signin');
    }
  });

  test('signed-in users are redirected away from the auth pages', async ({ page }) => {
    await signupAndLogin(
      page,
      uniqueEmail('playwright-auth-redirect'),
      'password123',
      'Auth Redirect User'
    );

    await page.goto('/auth/signin');
    await expect(page).toHaveURL(/.*dashboard/, { timeout: 15000 });
  });

  test('dashboard shows charts', async ({ page }) => {
    // Login first with unique email
    const testEmail = uniqueEmail('playwright-charts');
    await signupAndLogin(page, testEmail, 'password123', 'Test Charts User');

    // Check charts are visible - use headings within cards
    await expect(page.locator('h3:has-text("Spending by Category")')).toBeVisible();
    await expect(page.locator('h3:has-text("Cash Flow")')).toBeVisible();
    await expect(page.locator('h3:has-text("Net Worth")')).toBeVisible();
    await expect(page.locator('h3:has-text("Income vs Expenses")')).toBeVisible();
  });
});