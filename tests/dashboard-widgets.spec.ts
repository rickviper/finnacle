import { test, expect } from '@playwright/test';
import {
  signupAndLogin,
  createAccount,
  createTransaction,
  createBudget,
  createRecurringRule,
  getOrCreateCategory,
  uniqueEmail,
} from './helpers';

test.describe('Dashboard bills and budgets', () => {
  test('a nearing budget shows in the widget and raises an alert', async ({ page }) => {
    const email = uniqueEmail('dash-budget');
    await signupAndLogin(page, email, 'Password123!', 'Budget Alert User');

    const accountId = await createAccount(page, 'Budget Account', 'CHECKING', 1000);
    const categoryId = await getOrCreateCategory(page, 'Groceries');
    const now = new Date();
    await createBudget(page, categoryId, 100, now.getMonth() + 1, now.getFullYear());
    // 90 of 100 spent: past the 80% alert threshold, under the limit.
    expect(await createTransaction(page, accountId, categoryId, -90, 'Weekly shop')).toBeTruthy();

    await page.goto('/dashboard');

    const widget = page.locator('[data-testid="budgets-widget-card"]');
    await expect(widget).toBeVisible({ timeout: 15000 });
    await expect(widget.getByText('Groceries')).toBeVisible();
    await expect(widget.getByText('90%')).toBeVisible();

    const banner = page.locator('[data-testid="budget-alert-banner"]');
    await expect(banner).toBeVisible();
    await expect(page.locator('[data-testid="budget-alert-message"]')).toContainText('Groceries is at 90% of its budget');
  });

  test('a recurring schedule appears under upcoming bills', async ({ page }) => {
    const email = uniqueEmail('dash-bills');
    await signupAndLogin(page, email, 'Password123!', 'Bills User');

    const accountId = await createAccount(page, 'Bills Account', 'CHECKING', 500);
    const categoryId = await getOrCreateCategory(page, 'Subscriptions');

    const nextDate = new Date();
    nextDate.setDate(nextDate.getDate() + 5);
    await createRecurringRule(
      page,
      'Streaming Service',
      categoryId,
      accountId,
      -15,
      'MONTHLY',
      nextDate.toISOString()
    );

    await page.goto('/dashboard');

    const widget = page.locator('[data-testid="upcoming-bills-card"]');
    await expect(widget).toBeVisible({ timeout: 15000 });
    await expect(widget.getByText('Streaming Service')).toBeVisible();
    await expect(widget.getByText('Due in 5 days')).toBeVisible();
    await expect(widget.getByText('-₹15.00')).toBeVisible();
  });

  test('disabling budget alerts hides the banner', async ({ page }) => {
    const email = uniqueEmail('dash-noalert');
    await signupAndLogin(page, email, 'Password123!', 'Quiet User');

    const accountId = await createAccount(page, 'Quiet Account', 'CHECKING', 1000);
    const categoryId = await getOrCreateCategory(page, 'Dining');
    const now = new Date();
    await createBudget(page, categoryId, 50, now.getMonth() + 1, now.getFullYear());
    expect(await createTransaction(page, accountId, categoryId, -50, 'Overspend')).toBeTruthy();

    // Turn the budgetAlerts preference off through the settings API. The
    // endpoint validates the full notification set, so read-then-write.
    const current = await page.request.get('/api/auth/notifications');
    expect(current.ok()).toBeTruthy();
    const prefs = (await current.json()).preferences;
    const res = await page.request.put('/api/auth/notifications', {
      data: { ...prefs, budgetAlerts: false },
    });
    expect(res.ok()).toBeTruthy();

    await page.goto('/dashboard');
    await expect(page.locator('[data-testid="budgets-widget-card"]')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[data-testid="budget-alert-banner"]')).toHaveCount(0);
  });
});
