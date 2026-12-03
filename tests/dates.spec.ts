import { test, expect } from '@playwright/test';
import {
  createAccount,
  createBudget,
  createCategory,
  createTransaction,
  signupAndLogin,
  uniqueEmail,
} from './helpers';

// Keep the browser's calendar in the same timezone as the test runner.
test.use({ timezoneId: 'America/New_York' });

test.describe('Calendar and reporting integrity', () => {
  test('summaries exclude pending rows and filter the requested local day', async ({
    page,
  }) => {
    await signupAndLogin(page, uniqueEmail('report-dates'), 'password123', 'Report Dates');
    const accountId = await createAccount(page, 'Report Date Account', 'CHECKING', 0);
    const categoryId = await createCategory(page, 'Report Date Category');

    expect(
      await createTransaction(
        page,
        accountId,
        categoryId,
        100,
        'January First Posted',
        '2026-01-01T05:00:00.000Z'
      )
    ).toBe(true);
    expect(
      await createTransaction(
        page,
        accountId,
        categoryId,
        50,
        'January First Pending',
        '2026-01-01T05:00:00.000Z',
        true
      )
    ).toBe(true);
    expect(
      await createTransaction(
        page,
        accountId,
        categoryId,
        25,
        'December Thirty First',
        '2025-12-31T05:00:00.000Z'
      )
    ).toBe(true);

    const unfiltered = await page.request.post('/api/reports/transactions', {
      data: { type: 'summary' },
    });
    expect((await unfiltered.json()).summary.totalIncome).toBe(125);

    const filtered = await page.request.post('/api/reports/transactions', {
      data: { type: 'summary', startDate: '2026-01-01', endDate: '2026-01-01' },
    });
    const { summary } = await filtered.json();
    expect(summary.totalIncome).toBe(100);
    expect(summary.totalExpenses).toBe(0);
    expect(summary.byMonth).toHaveLength(1);
    expect(summary.byMonth[0].income).toBe(100);
  });

  test('impossible dates are rejected instead of normalized', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('invalid-dates'), 'password123', 'Invalid Dates');
    const accountId = await createAccount(page, 'Invalid Date Account', 'CHECKING', 0);

    const goal = await page.request.post('/api/goals', {
      data: {
        name: 'Impossible Date Goal',
        targetAmount: 100,
        accountId,
        targetDate: '2026-02-30',
      },
    });
    expect(goal.status()).toBe(400);

    const transaction = await page.request.post('/api/transactions', {
      data: {
        accountId,
        amount: 10,
        date: '2026-02-30T00:00:00.000Z',
        merchant: 'Impossible Date',
      },
    });
    expect(transaction.status()).toBe(400);

    const imported = await page.request.post('/api/sync/import', {
      data: {
        accountId,
        transactions: [
          { date: '02/30/2026', merchant: 'Bad Slash Date', amount: -5 },
          { date: '2026-02-30', merchant: 'Bad ISO Date', amount: -5 },
          { date: '2026-02-28', merchant: 'Valid Date', amount: -5 },
        ],
      },
    });
    expect(imported.ok()).toBeTruthy();
    expect(await imported.json()).toMatchObject({ imported: 1, skipped: 2 });

    const account = await (await page.request.get(`/api/accounts/${accountId}`)).json();
    expect(account.account.balance).toBe(-5);
  });

  test('date-only imports count in the same local budget month', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('import-month'), 'password123', 'Import Month');
    const accountId = await createAccount(page, 'Import Month Account', 'CHECKING', 0);
    const categoryId = await createCategory(page, 'Import Month Category');
    const budgetId = await createBudget(page, categoryId, 100, 1, 2026);

    const imported = await page.request.post('/api/sync/import', {
      data: {
        accountId,
        transactions: [
          {
            date: '2026-01-01',
            merchant: 'First Local Day',
            amount: -10,
            categoryId,
          },
        ],
      },
    });
    expect(imported.ok()).toBeTruthy();

    const budget = await (await page.request.get(`/api/budgets/${budgetId}`)).json();
    expect(budget.budget.spent).toBe(10);
  });

  test('the transaction form defaults to the local calendar date', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('form-date'), 'password123', 'Form Date');
    await createAccount(page, 'Form Date Account', 'CHECKING', 0);
    await page.goto('/dashboard/transactions');
    await page.getByTestId('add-transaction-button').click();

    const expected = await page.evaluate(() => {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    });
    await expect(page.locator('input[type="date"]').first()).toHaveValue(expected);
  });
});
