import { test, expect } from '@playwright/test';
import {
  createAccount,
  selectRadixOption,
  signupAndLogin,
  uniqueEmail,
} from './helpers';

test.describe('Foresight dashboard', () => {
  test('creates and previews a one-off scenario without changing the ledger', async ({
    page,
  }) => {
    await signupAndLogin(page, uniqueEmail('foresight-ui'), 'password123', 'Foresight UI');
    const accountId = await createAccount(page, 'Main', 'CHECKING', 100);

    await page.goto('/dashboard/foresight');
    await expect(page.getByTestId('foresight-empty')).toBeVisible();
    await page.getByTestId('new-scenario-button').click();
    await expect(page.getByTestId('scenario-name-input')).toBeVisible();
    await page.getByTestId('scenario-name-input').fill('Large Purchase');
    await page.getByTestId('add-override-button').click();
    await page.getByTestId('override-merchant').fill('Laptop');
    await selectRadixOption(page, 'override-account', 'Main (checking)');
    await page.getByTestId('override-amount').fill('-30');
    await page.getByTestId('override-month-index').fill('0');
    await page.getByTestId('add-override-submit').click();
    await page.getByTestId('save-preview-button').click();

    await expect(page.getByTestId('scenario-final-net-worth')).toHaveText('₹70.00');
    await expect(page.getByTestId('foresight-projection-chart')).toBeVisible();
    await expect(page.getByTestId('projection-table')).toBeVisible();
    await expect(page.getByTestId('override-list')).toContainText('Laptop');
    await expect(page.getByTestId('foresight-explanations')).toContainText('₹30.00 less');

    const account = await (await page.request.get(`/api/accounts/${accountId}`)).json();
    expect(account.account.balance).toBe(100);
    const transactions = await (await page.request.get('/api/transactions')).json();
    expect(transactions.pagination.total).toBe(0);
  });

  test('shows goal progress from scenario contributions', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('foresight-goal'), 'password123', 'Foresight Goal');
    const cashId = await createAccount(page, 'Cash', 'CHECKING', 100);
    const savingsId = await createAccount(page, 'Savings', 'SAVINGS', 0);
    const goalRes = await page.request.post('/api/goals', {
      data: { name: 'Emergency Fund', targetAmount: 50, accountId: savingsId },
    });
    expect(goalRes.ok()).toBeTruthy();

    await page.goto('/dashboard/foresight');
    await page.getByTestId('new-scenario-button').click();
    await page.getByTestId('scenario-name-input').fill('Monthly Saving');
    await page.getByTestId('scenario-horizon-input').fill('1');
    await page.getByTestId('add-override-button').click();
    await selectRadixOption(page, 'override-type-select', 'Monthly goal contribution');
    await selectRadixOption(page, 'override-goal', 'Emergency Fund');
    await selectRadixOption(page, 'override-source-account', 'Cash (checking)');
    await page.getByTestId('override-monthly-amount').fill('25');
    await page.getByTestId('override-contribution-start').fill('0');
    await page.getByTestId('add-override-submit').click();
    await page.getByTestId('save-preview-button').click();

    await expect(page.getByTestId('goal-outcomes')).toContainText('50%');
    await expect(page.getByTestId('scenario-final-net-worth')).toHaveText('₹100.00');
    const cash = await (await page.request.get(`/api/accounts/${cashId}`)).json();
    expect(cash.account.balance).toBe(100);
  });

  test('shows shortfalls, rebases, and deletes only the scenario', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('foresight-shortfall'), 'password123', 'Foresight Shortfall');
    const accountId = await createAccount(page, 'Short Cash', 'CHECKING', 20);
    const created = await page.request.post('/api/foresight/scenarios', {
      data: {
        name: 'Shortfall Scenario',
        horizonMonths: 1,
        overrides: [
          {
            id: 'large-expense',
            type: 'oneOff',
            accountId,
            merchant: 'Large Expense',
            amount: -30,
            monthIndex: 0,
          },
        ],
      },
    });
    const scenario = (await created.json()).scenario;

    await page.goto('/dashboard/foresight');
    await page.getByTestId(`scenario-item-${scenario.id}`).click();
    await expect(page.getByTestId('shortfall-card')).toContainText('₹10.00');
    await page.getByTestId('rebase-scenario').click();
    await expect(page.getByTestId('shortfall-card')).toBeVisible();

    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Delete scenario', exact: true }).click();
    await expect(page.getByTestId('foresight-empty')).toBeVisible();
    const account = await (await page.request.get(`/api/accounts/${accountId}`)).json();
    expect(account.account.balance).toBe(20);
  });

  test('applies a plan through the confirmation dialog', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('foresight-apply-ui'), 'password123', 'Foresight Apply UI');
    const accountId = await createAccount(page, 'Apply UI Cash', 'CHECKING', 100);
    const categoryId = await (await page.request.post('/api/categories', {
      data: { name: 'Apply UI Category', color: '#141414' },
    }).then((res) => res.json())).category.id;
    const created = await page.request.post('/api/foresight/scenarios', {
      data: {
        name: 'Apply UI Plan',
        horizonMonths: 1,
        overrides: [{ id: 'budget', type: 'budgetOverride', categoryId, amount: 200 }],
      },
    });
    const scenario = (await created.json()).scenario;

    await page.goto('/dashboard/foresight');
    await page.getByTestId(`scenario-item-${scenario.id}`).click();
    await page.getByTestId('apply-scenario-button').click();
    await expect(page.getByTestId('apply-summary')).toContainText('Apply UI Category');
    await page.getByTestId('confirm-apply-button').click();
    await expect(page.getByText('Scenario applied', { exact: true })).toBeVisible();

    const budget = await page.request.get(`/api/budgets?month=${new Date().getMonth() + 1}&year=${new Date().getFullYear()}`);
    const body = await budget.json();
    expect(body.budgets[0].amount).toBe(200);
    const account = await (await page.request.get(`/api/accounts/${accountId}`)).json();
    expect(account.account.balance).toBe(100);
  });

  test('marks Foresight as the active navigation item', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('foresight-nav'), 'password123', 'Foresight Nav');
    await page.goto('/dashboard/foresight');
    const active = page.locator('nav[aria-label="Main navigation"] a[aria-current="page"]');
    await expect(active).toHaveCount(1);
    await expect(active).toContainText('Foresight');
  });
});
