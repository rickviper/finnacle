import { test, expect } from '@playwright/test';
import {
  createAccount,
  createCategory,
  createTransaction,
  signupAndLogin,
  uniqueEmail,
} from './helpers';

/**
 * The dashboard used to render hardcoded chart values. These tests assert the
 * charts are computed from the user's own transactions.
 */
test.describe('Dashboard data integrity', () => {
  test('charts reflect real transactions, not mock data', async ({ page }) => {
    const email = uniqueEmail('playwright-dashboard-data');
    await signupAndLogin(page, email, 'password123', 'Dashboard Data User');

    const accountId = await createAccount(page, 'Dash Checking', 'CHECKING', 1000);
    const categoryId = await createCategory(page, 'Dash Groceries', '#ef4444');
    expect(accountId).toBeTruthy();
    expect(categoryId).toBeTruthy();

    const now = new Date();
    // Two months ago: income 1000, expense 250
    await createTransaction(
      page,
      accountId,
      categoryId,
      1000,
      'Old Paycheck',
      new Date(now.getFullYear(), now.getMonth() - 2, 5).toISOString()
    );
    await createTransaction(
      page,
      accountId,
      categoryId,
      -250,
      'Old Groceries',
      new Date(now.getFullYear(), now.getMonth() - 2, 8).toISOString()
    );
    // This month: income 500, expense 120
    await createTransaction(
      page,
      accountId,
      categoryId,
      500,
      'New Paycheck',
      new Date(now.getFullYear(), now.getMonth(), 3).toISOString()
    );
    await createTransaction(
      page,
      accountId,
      categoryId,
      -120,
      'New Groceries',
      new Date(now.getFullYear(), now.getMonth(), 6).toISOString()
    );

    const res = await page.request.get('/api/dashboard');
    expect(res.ok()).toBeTruthy();
    const data = await res.json();

    // Cash flow: the current month must show only the current month's amounts.
    const cashFlow = data.cashFlow as Array<{
      month: string;
      income: number;
      expense: number;
    }>;
    expect(cashFlow).toHaveLength(6);

    const last = cashFlow[cashFlow.length - 1];
    expect(last.income).toBe(500);
    expect(last.expense).toBe(120);

    const twoMonthsAgo = cashFlow[cashFlow.length - 3];
    expect(twoMonthsAgo.income).toBe(1000);
    expect(twoMonthsAgo.expense).toBe(250);

    // Months with no activity must be zero, not the old mock values.
    const empty = cashFlow.find((m) => m.income === 0 && m.expense === 0);
    expect(empty).toBeDefined();
    for (const m of cashFlow) {
      expect(m.income).toBeLessThanOrEqual(1000);
      expect(m.expense).toBeLessThanOrEqual(250);
    }

    // Net worth: 1000 starting balance + 1000 + 500 income - 250 - 120 spend.
    const netWorth = data.netWorth as Array<{ month: string; netWorth: number }>;
    expect(netWorth[netWorth.length - 1].netWorth).toBe(2130);
    // Two months ago the balance was 1000 + 1000 - 250 = 1750.
    expect(netWorth[netWorth.length - 3].netWorth).toBe(1750);

    // Spending by category is the current month's expenses only.
    const spending = data.spendingByCategory as Array<{
      category: string;
      amount: number;
    }>;
    const groceries = spending.find((s) => s.category === 'Dash Groceries');
    expect(groceries?.amount).toBe(120);

    // Stats carry real month-over-month changes rather than a hardcoded 0.
    const stats = data.stats as Array<{ name: string; value: number; change: number }>;
    const income = stats.find((s) => s.name === 'Income (This Month)');
    expect(income?.value).toBe(500);
    expect(income?.change).not.toBe(0);
  });

  test('dashboard UI shows the real numbers', async ({ page }) => {
    const email = uniqueEmail('playwright-dashboard-ui');
    await signupAndLogin(page, email, 'password123', 'Dashboard UI User');

    const accountId = await createAccount(page, 'UI Dash Checking', 'CHECKING', 500);
    const categoryId = await createCategory(page, 'UI Dash Coffee', '#f97316');
    expect(accountId).toBeTruthy();
    expect(categoryId).toBeTruthy();

    await createTransaction(
      page,
      accountId,
      categoryId,
      -42.5,
      'Dashboard Coffee',
      new Date().toISOString()
    );

    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');

    // The total balance reflects the account minus the expense.
    await expect(page.locator('text=₹457.50').first()).toBeVisible({ timeout: 15000 });

    // The chart legend shows the real category name, not a mock one.
    await expect(page.locator('text=UI Dash Coffee').first()).toBeVisible({
      timeout: 15000,
    });
  });
});
