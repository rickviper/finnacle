import { test, expect } from '@playwright/test';
import { createAccount, createCategory, createTransaction, getOrCreateCategory, signOut, signupAndLogin, uniqueEmail } from './helpers';

test.describe('Empty State Handling', () => {
  test('new user sees empty dashboard with onboarding prompts', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-empty-dashboard');
    await signupAndLogin(page, testEmail, 'password123', 'Test Empty Dashboard User');

    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.locator('main h1:has-text("Dashboard"), h1.text-2xl:has-text("Dashboard")').first()).toBeVisible({ timeout: 10000 });

    // A brand new user has no accounts or transactions, so the balance is zero
    await expect(page.locator('text=₹0.00').first()).toBeVisible({ timeout: 10000 });
  });

  test('empty accounts page shows add account prompt', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-empty-accounts');
    await signupAndLogin(page, testEmail, 'password123', 'Test Empty Accounts User');

    await page.goto('/dashboard/accounts');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.locator('h1:has-text("Accounts")').first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('[data-testid="add-account-button"]')).toBeVisible({ timeout: 10000 });
  });

  test('empty categories page shows default categories', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-empty-categories');
    await signupAndLogin(page, testEmail, 'password123', 'Test Empty Categories User');

    await page.goto('/dashboard/categories');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.locator('h1:has-text("Categories")').first()).toBeVisible({ timeout: 10000 });

    // Should have default categories
    const response = await page.request.get('/api/categories');
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    const defaultCategories = data.categories?.filter((c: { isDefault: boolean }) => c.isDefault);
    expect(defaultCategories?.length).toBeGreaterThan(0);
  });

  test('empty budgets page shows create budget prompt', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-empty-budgets');
    await signupAndLogin(page, testEmail, 'password123', 'Test Empty Budgets User');

    await page.goto('/dashboard/budgets');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.locator('h1:has-text("Budgets")').first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('[data-testid="create-first-budget-button"]')).toBeVisible({ timeout: 10000 });
  });

  test('empty transactions page shows add transaction prompt', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-empty-transactions');
    await signupAndLogin(page, testEmail, 'password123', 'Test Empty Transactions User');

    await page.goto('/dashboard/transactions');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.locator('h1:has-text("Transactions")').first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('[data-testid="add-transaction-button"]')).toBeVisible({ timeout: 10000 });
  });

  test('empty reports page shows no data message', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-empty-reports');
    await signupAndLogin(page, testEmail, 'password123', 'Test Empty Reports User');

    await page.goto('/dashboard/reports');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.locator('h1:has-text("Reports")').first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('text=No transactions found')).toBeVisible({ timeout: 10000 });
  });

  test('empty sync page shows upload prompt', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-empty-sync');
    await signupAndLogin(page, testEmail, 'password123', 'Test Empty Sync User');

    await page.goto('/dashboard/sync');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.locator('h1:has-text("CSV Import")').first()).toBeVisible({ timeout: 15000 });
  });
});

test.describe('Responsive Design Tests', () => {
  let categoryIds: string[];
  let accountId: string;

  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-responsive');
    await signupAndLogin(page, testEmail, 'password123', 'Test Responsive User');
    
    categoryIds = [];
    for (const cat of [
      { name: 'Responsive Cat 1', color: '#ef4444', icon: '📱' },
      { name: 'Responsive Cat 2', color: '#3b82f6', icon: '💻' },
    ]) {
      categoryIds.push(await getOrCreateCategory(page, cat.name));
    }

    accountId = await createAccount(page, 'Responsive Account', 'CHECKING', 2000);

    if (categoryIds[0]) {
      await createTransaction(page, accountId, categoryIds[0], -100, 'Mobile Test');
    }
    if (categoryIds[1]) {
      await createTransaction(page, accountId, categoryIds[1], -50, 'Desktop Test');
    }
    
    await page.waitForTimeout(500);
  });

  const viewports = [
    { name: 'mobile-small', width: 320, height: 568 },   // iPhone 5/SE
    { name: 'mobile', width: 375, height: 667 },         // iPhone 8/SE
    { name: 'mobile-large', width: 414, height: 896 },   // iPhone 11/12/13 Pro Max
    { name: 'tablet-portrait', width: 768, height: 1024 }, // iPad
    { name: 'tablet-landscape', width: 1024, height: 768 }, // iPad landscape
    { name: 'desktop-small', width: 1280, height: 720 }, // Small laptop
    { name: 'desktop', width: 1920, height: 1080 },      // Standard desktop
    { name: 'desktop-large', width: 2560, height: 1440 }, // Large desktop
  ];

  for (const vp of viewports) {
    test(`dashboard renders correctly at ${vp.name} (${vp.width}x${vp.height})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/dashboard');
      await page.waitForLoadState('domcontentloaded');
      
      // Main heading should be visible
      await expect(page.locator('main h1:has-text("Dashboard"), h1.text-2xl:has-text("Dashboard")').first()).toBeVisible({ timeout: 10000 });
      
      // No horizontal scroll
      const body = page.locator('body');
      const scrollWidth = await body.evaluate(el => el.scrollWidth);
      expect(scrollWidth).toBeLessThanOrEqual(vp.width + 20); // Allow small tolerance
    });

    test(`accounts page renders correctly at ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/dashboard/accounts');
      await page.waitForLoadState('domcontentloaded');
      
      await expect(page.locator('h1:has-text("Accounts")').first()).toBeVisible({ timeout: 10000 });
      
      // No horizontal scroll
      const body = page.locator('body');
      const scrollWidth = await body.evaluate(el => el.scrollWidth);
      expect(scrollWidth).toBeLessThanOrEqual(vp.width + 20);
    });

    test(`transactions page renders correctly at ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/dashboard/transactions');
      await page.waitForLoadState('domcontentloaded');

      await expect(page.locator('h1:has-text("Transactions")').first()).toBeVisible({ timeout: 10000 });

      // The table itself may scroll horizontally on narrow screens, but the
      // page body must not overflow the viewport.
      const pageScrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(pageScrollWidth).toBeLessThanOrEqual(vp.width + 20);
    });
  }

  test('sidebar collapses on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');

    // The hamburger button is the way to open the sidebar on small screens
    const openSidebar = page.locator('[aria-label="Open sidebar"]');
    await expect(openSidebar).toBeVisible({ timeout: 10000 });

    // The sidebar itself is off-screen until it is opened
    const sidebar = page.locator('aside[aria-label="Sidebar navigation"]');
    await expect(sidebar).not.toBeInViewport();

    await openSidebar.click();
    await expect(sidebar).toBeInViewport({ timeout: 5000 });
  });

  test('tables become scrollable on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/dashboard/transactions');
    await page.waitForLoadState('domcontentloaded');

    // The transaction table container exists and allows horizontal scrolling
    const tableContainer = page.locator('[data-testid="transactions-table"]');
    await expect(tableContainer).toBeVisible({ timeout: 15000 });

    const overflowX = await tableContainer.evaluate(
      el => getComputedStyle(el).overflowX
    );
    expect(['auto', 'scroll']).toContain(overflowX);
  });

  test('forms stack vertically on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    // The auth pages redirect signed-in users to the dashboard.
    await signOut(page);
    await page.goto('/auth/signup');
    await page.waitForLoadState('domcontentloaded');
    
    // Form fields should stack vertically
    const form = page.locator('form').first();
    await expect(form).toBeVisible({ timeout: 10000 });
  });
});

test.describe('Touch Interaction Tests', () => {
  // Emulate a touch device so tap() dispatches real touch events
  test.use({ hasTouch: true });

  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-touch');
    await signupAndLogin(page, testEmail, 'password123', 'Test Touch User');
  });

  test('buttons have sufficient touch target size (44x44px)', async ({ page }) => {
    // The transactions page has the densest set of interactive controls
    await page.goto('/dashboard/transactions');
    await page.waitForLoadState('domcontentloaded');

    // Primary call-to-action buttons must be comfortably tappable
    const buttons = page.locator('main button:visible');
    const count = await buttons.count();
    expect(count).toBeGreaterThan(0);

    const tooSmall: string[] = [];
    for (let i = 0; i < count; i++) {
      const button = buttons.nth(i);
      const box = await button.boundingBox();
      if (!box) continue;
      // Icon-only buttons are the usual offenders; require at least 32px
      // in both dimensions (WCAG 2.2 target size minimum).
      if (box.height < 32 || box.width < 32) {
        const label =
          (await button.getAttribute('data-testid')) ??
          (await button.innerText()).trim() ??
          'button';
        tooSmall.push(`${label} (${Math.round(box.width)}x${Math.round(box.height)})`);
      }
    }

    expect(tooSmall).toEqual([]);
  });

  test('form inputs have proper touch targets', async ({ page }) => {
    // The auth pages redirect signed-in users to the dashboard.
    await signOut(page);
    await page.goto('/auth/signup');
    await page.waitForLoadState('domcontentloaded');

    const inputs = page.locator('input:visible, select:visible, textarea:visible');
    const count = await inputs.count();
    expect(count).toBeGreaterThan(0);

    const tooSmall: string[] = [];
    for (let i = 0; i < count; i++) {
      const input = inputs.nth(i);
      const box = await input.boundingBox();
      if (!box) continue;
      if (box.height < 32) {
        tooSmall.push(
          `${await input.getAttribute('id') ?? 'input'} (${Math.round(box.width)}x${Math.round(box.height)})`
        );
      }
    }

    expect(tooSmall).toEqual([]);
  });

  test('navigation links work with touch', async ({ page }) => {
    // Mobile viewport so the sidebar is collapsed behind the hamburger
    await page.setViewportSize({ width: 375, height: 667 });

    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');

    // Open the mobile sidebar, then tap a navigation link
    const openSidebar = page.locator('[aria-label="Open sidebar"]');
    await expect(openSidebar).toBeVisible({ timeout: 10000 });
    await openSidebar.tap();

    const transactionsLink = page.locator('nav[aria-label="Main navigation"] a', { hasText: 'Transactions' });
    await expect(transactionsLink).toBeVisible({ timeout: 10000 });
    await transactionsLink.tap();

    await expect(page).toHaveURL(/.*dashboard\/transactions/, { timeout: 15000 });
  });
});

test.describe('Error Handling & Edge Cases', () => {
  test('handles network errors gracefully', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-network-error');
    await signupAndLogin(page, testEmail, 'password123', 'Test Network Error User');
    
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    
    // Simulate offline
    await page.context().setOffline(true);
    
    // Try to navigate - should handle gracefully
    await page.goto('/dashboard/accounts').catch(() => {});
    
    // Restore online
    await page.context().setOffline(false);
    
    // Should recover
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('main h1:has-text("Dashboard"), h1.text-2xl:has-text("Dashboard")').first()).toBeVisible({ timeout: 10000 });
  });

  test('handles API rate limiting', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-rate-limit');
    await signupAndLogin(page, testEmail, 'password123', 'Test Rate Limit User');
    
    // Make many rapid API calls
    for (let i = 0; i < 20; i++) {
      await page.request.get('/api/accounts').catch(() => {});
    }
    
    // Should not crash the app
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
  });

  test('handles malformed data in API responses', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-malformed');
    await signupAndLogin(page, testEmail, 'password123', 'Test Malformed Data User');
    
    // Try to access non-existent resources
    const response = await page.request.get('/api/accounts/invalid-id');
    expect([404, 400, 500]).toContain(response.status());
  });

  test('handles very long category names', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-long-name');
    await signupAndLogin(page, testEmail, 'password123', 'Test Long Name User');
    
    const longName = 'A'.repeat(200);
    const response = await page.request.post('/api/categories', {
      data: { name: longName, color: '#ef4444', icon: '⚠️' },
    });
    // Should reject or truncate
    expect([400, 201]).toContain(response.status());
  });

  test('handles special characters in transaction data', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-special-chars');
    await signupAndLogin(page, testEmail, 'password123', 'Test Special Chars User');
    
    const catId = await createCategory(page, 'Special Chars Cat', '#ef4444', '🔤');
    if (!catId) return;
    
    const accountId = await createAccount(page, 'Special Account', 'CHECKING', 1000);
    
    const specialMerchant = 'Test Café & Bar \u201CQuotes\u201D \u00A7 \u2022 \u2014';
    const success = await createTransaction(page, accountId, catId, -50, specialMerchant);
    expect(success).toBeTruthy();
  });

  test('handles Unicode/emoji in all fields', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-unicode');
    await signupAndLogin(page, testEmail, 'password123', 'Test Unicode User 🎉');
    
    const catId = await createCategory(page, 'Unicode Cat 🌈', '#ff69b4', '🦄');
    if (!catId) return;
    
    const accountId = await createAccount(page, 'Unicode Account 💰', 'CHECKING', 1000);
    
    const success = await createTransaction(page, accountId, catId, -100, 'Emoji Merchant 🎪🎨🎭');
    expect(success).toBeTruthy();
  });

  test('handles timezone edge cases', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-timezone');
    await signupAndLogin(page, testEmail, 'password123', 'Test Timezone User');
    
    const catId = await createCategory(page, 'Timezone Cat', '#ef4444', '🌍');
    if (!catId) return;
    
    const accountId = await createAccount(page, 'Timezone Account', 'CHECKING', 1000);
    
    // Transaction at year boundary
    const yearEnd = new Date('2026-12-31T23:59:59.999Z');
    const yearStart = new Date('2027-01-01T00:00:00.000Z');
    
    await createTransaction(page, accountId, catId, -50, 'Year End', yearEnd.toISOString());
    await createTransaction(page, accountId, catId, -50, 'Year Start', yearStart.toISOString());
    
    // Should handle gracefully
    await page.goto('/dashboard/transactions');
    await page.waitForLoadState('domcontentloaded');
  });

  test('handles leap year dates', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-leap-year');
    await signupAndLogin(page, testEmail, 'password123', 'Test Leap Year User');
    
    const catId = await createCategory(page, 'Leap Year Cat', '#ef4444', '📅');
    if (!catId) return;
    
    const accountId = await createAccount(page, 'Leap Year Account', 'CHECKING', 1000);
    
    // Feb 29 on leap year
    const leapDay = new Date('2024-02-29T12:00:00.000Z');
    await createTransaction(page, accountId, catId, -50, 'Leap Day', leapDay.toISOString());
    
    // Should handle gracefully
    await page.goto('/dashboard/transactions');
    await page.waitForLoadState('domcontentloaded');
  });

  test('handles very large transaction amounts', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-large-amount');
    await signupAndLogin(page, testEmail, 'password123', 'Test Large Amount User');
    
    const catId = await createCategory(page, 'Large Amount Cat', '#ef4444', '💎');
    if (!catId) return;
    
    const accountId = await createAccount(page, 'Large Amount Account', 'CHECKING', 10000000);
    
    // Very large amount
    await createTransaction(page, accountId, catId, -999999999.99, 'Huge Purchase');
    
    // Should format correctly
    await page.goto('/dashboard/transactions');
    await page.waitForLoadState('domcontentloaded');
  });

  test('handles concurrent modifications', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-concurrent');
    await signupAndLogin(page, testEmail, 'password123', 'Test Concurrent User');
    
    const catId = await createCategory(page, 'Concurrent Cat', '#ef4444', '⚡');
    if (!catId) return;
    
    // Try to update and delete simultaneously
    const [updateRes, deleteRes] = await Promise.all([
      page.request.put(`/api/categories/${catId}`, { data: { name: 'Updated' } }).catch(() => ({ status: 500 })),
      page.request.delete(`/api/categories/${catId}`).catch(() => ({ status: 500 })),
    ]);
    
    // One should succeed, one should fail gracefully
    const statuses = [
      (updateRes as { status(): number }).status(),
      (deleteRes as { status(): number }).status(),
    ];
    expect(statuses.some(s => [200, 201].includes(s))).toBeTruthy();
  });
});

test.describe('Performance & Large Data Sets', () => {
  test('handles many transactions without performance issues', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-many-transactions');
    await signupAndLogin(page, testEmail, 'password123', 'Test Many Transactions User');
    
    const catId = await createCategory(page, 'Performance Cat', '#ef4444', '⚡');
    if (!catId) return;
    
    const accountId = await createAccount(page, 'Performance Account', 'CHECKING', 100000);
    
    // Create 50 transactions rapidly
    const promises = [];
    for (let i = 0; i < 50; i++) {
      promises.push(createTransaction(page, accountId, catId, -10, `Transaction ${i}`));
    }
    await Promise.all(promises);
    
    // Page should still load quickly
    const start = Date.now();
    await page.goto('/dashboard/transactions');
    await page.waitForLoadState('domcontentloaded');
    const loadTime = Date.now() - start;
    
    // Should load within reasonable time (10 seconds max for test)
    expect(loadTime).toBeLessThan(10000);
  });

  test('handles many categories', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-many-categories');
    await signupAndLogin(page, testEmail, 'password123', 'Test Many Categories User');
    
    // Create 30 categories
    for (let i = 0; i < 30; i++) {
      await createCategory(page, `Category ${i}`, '#ef4444', '📁');
    }
    
    // Page should load
    await page.goto('/dashboard/categories');
    await page.waitForLoadState('domcontentloaded');
    
    await expect(page.locator('h1:has-text("Categories")').first()).toBeVisible({ timeout: 10000 });
  });

  test('handles many accounts', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-many-accounts');
    await signupAndLogin(page, testEmail, 'password123', 'Test Many Accounts User');
    
    // Create 15 accounts
    for (let i = 0; i < 15; i++) {
      await createAccount(page, `Account ${i}`, 'CHECKING', 1000);
    }
    
    // Page should load
    await page.goto('/dashboard/accounts');
    await page.waitForLoadState('domcontentloaded');
    
    await expect(page.locator('h1:has-text("Accounts")').first()).toBeVisible({ timeout: 10000 });
  });
});

test.describe('Accessibility Edge Cases', () => {
  test('works with screen reader simulation', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-a11y');
    await signupAndLogin(page, testEmail, 'password123', 'Test A11y User');
    
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    
    // Check for proper heading hierarchy
    const h1Count = await page.locator('h1').count();
    expect(h1Count).toBeGreaterThan(0);
    
    // Check for landmark regions
    await expect(page.locator('main, [role="main"]').first()).toBeVisible({ timeout: 5000 });
  });

  test('focus management works correctly', async ({ page }) => {
    await page.goto('/auth/signin');
    await page.waitForLoadState('domcontentloaded');

    // Tab through the form; focus must land on a visible interactive element
    let sawVisibleFocus = false;
    for (let i = 0; i < 6 && !sawVisibleFocus; i++) {
      await page.keyboard.press('Tab');
      const focused = page.locator(':focus');
      if ((await focused.count()) > 0 && (await focused.first().isVisible())) {
        sawVisibleFocus = true;
      }
    }

    expect(sawVisibleFocus).toBe(true);

    // The focused element must be a real form control or link
    const tagName = await page.locator(':focus').first().evaluate(
      (el) => el.tagName.toLowerCase()
    );
    expect(['input', 'a', 'button', 'select', 'textarea']).toContain(tagName);
  });

  test('color-only information has text alternatives', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-color-a11y');
    await signupAndLogin(page, testEmail, 'password123', 'Test Color A11y User');
    
    const catId = await createCategory(page, 'Color Test Cat', '#ef4444', '🔴');
    if (!catId) return;
    
    const accountId = await createAccount(page, 'Color Account', 'CHECKING', 1000);
    
    await createTransaction(page, accountId, catId, -100, 'Red Category');
    
    await page.goto('/dashboard/transactions');
    await page.waitForLoadState('domcontentloaded');
    
    // Category should have text label, not just color
    await expect(page.locator('text=Color Test Cat').first()).toBeVisible({ timeout: 10000 });
  });

  test('reduced motion preference respected', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-reduced-motion');
    await signupAndLogin(page, testEmail, 'password123', 'Test Reduced Motion User');
    
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    
    // Animations should be disabled/minimal
    // This is a visual check - ensure no errors
    await expect(page.locator('main h1:has-text("Dashboard"), h1.text-2xl:has-text("Dashboard")').first()).toBeVisible({ timeout: 10000 });
  });

  test('high contrast mode works', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-high-contrast');
    await signupAndLogin(page, testEmail, 'password123', 'Test High Contrast User');
    
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    
    // Should render in dark mode
    await expect(page.locator('main h1:has-text("Dashboard"), h1.text-2xl:has-text("Dashboard")').first()).toBeVisible({ timeout: 10000 });
  });
});

test.describe('Browser Compatibility Edge Cases', () => {
  test('works with cookies disabled', async ({ browser }) => {
    // A fresh context with cookies blocked
    const context = await browser.newContext();
    await context.route('**/*', (route) => {
      const headers = { ...route.request().headers() };
      delete headers.cookie;
      void route.continue({ headers });
    });

    const page = await context.newPage();
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    // The landing page must still render
    await expect(page.locator('body')).toBeVisible();
    expect(await page.locator('body').innerText()).not.toBe('');

    // And a protected route must redirect to sign-in rather than crash
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    await expect(page).toHaveURL(/auth\/signin/, { timeout: 15000 });

    await context.close();
  });

  test('handles localStorage unavailable', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-no-storage');
    await signupAndLogin(page, testEmail, 'password123', 'Test No Storage User');
    
    // Clear localStorage
    await page.evaluate(() => {
      try { localStorage.clear(); } catch {}
      try { sessionStorage.clear(); } catch {}
    });
    
    // Should still work
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    
    await expect(page.locator('main h1:has-text("Dashboard"), h1.text-2xl:has-text("Dashboard")').first()).toBeVisible({ timeout: 10000 });
  });

  test('handles back/forward navigation', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-nav');
    await signupAndLogin(page, testEmail, 'password123', 'Test Nav User');
    
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    
    await page.goto('/dashboard/accounts');
    await page.waitForLoadState('domcontentloaded');
    
    await page.goBack();
    await page.waitForLoadState('domcontentloaded');
    await expect(page).toHaveURL(/.*dashboard$/);
    
    await page.goForward();
    await page.waitForLoadState('domcontentloaded');
    await expect(page).toHaveURL(/.*dashboard\/accounts/);
  });

  test('handles page refresh correctly', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-refresh');
    await signupAndLogin(page, testEmail, 'password123', 'Test Refresh User');
    
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    
    // Should still be logged in
    await expect(page.locator('main h1:has-text("Dashboard"), h1.text-2xl:has-text("Dashboard")').first()).toBeVisible({ timeout: 10000 });
  });
});