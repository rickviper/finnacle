import { test, expect } from '@playwright/test';
import {
  createAccount,
  createBudget,
  createCategory,
  createRecurringRule,
  createTransaction,
  signupAndLogin,
  uniqueEmail,
} from './helpers';

test.describe('Currency conversion integrity', () => {
  test('converts every stored amount including goals exactly once', async ({
    page,
  }) => {
    await signupAndLogin(
      page,
      uniqueEmail('currency-conversion'),
      'password123',
      'Currency Conversion User'
    );

    const accountId = await createAccount(page, 'Conversion Account', 'CHECKING', 100);
    const categoryId = await createCategory(page, 'Conversion Category');
    expect(
      await createTransaction(page, accountId, categoryId, -40, 'Conversion Purchase')
    ).toBe(true);

    const now = new Date();
    const budgetId = await createBudget(
      page,
      categoryId,
      50,
      now.getMonth() + 1,
      now.getFullYear()
    );
    const ruleId = await createRecurringRule(
      page,
      'CONVERSION SUBSCRIPTION',
      categoryId,
      accountId,
      -5,
      'MONTHLY'
    );
    const goalRes = await page.request.post('/api/goals', {
      data: {
        name: 'Conversion Goal',
        targetAmount: 60,
        accountId,
      },
    });
    expect(goalRes.ok()).toBeTruthy();
    const goalId = (await goalRes.json()).goal.id;

    const convertedRes = await page.request.put('/api/auth/appearance', {
      data: { theme: 'dark', currency: 'USD', rate: 0.01 },
    });
    expect(convertedRes.ok()).toBeTruthy();
    const converted = await convertedRes.json();
    expect(converted.converted).toBe(true);
    expect(converted.rate).toBe(0.01);
    expect(converted.preferences.currency).toBe('USD');
    expect(converted.preferences.theme).toBe('dark');

    const accounts = await (await page.request.get('/api/accounts')).json();
    expect(accounts.accounts[0].balance).toBeCloseTo(0.6, 8);
    expect(accounts.accounts[0].currency).toBe('USD');

    const transactions = await (
      await page.request.get(`/api/transactions?accountId=${accountId}`)
    ).json();
    expect(transactions.transactions[0].amount).toBeCloseTo(-0.4, 8);

    const budget = await (await page.request.get(`/api/budgets/${budgetId}`)).json();
    expect(budget.budget.amount).toBeCloseTo(0.5, 8);
    expect(budget.budget.spent).toBeCloseTo(0.4, 8);

    const rules = await (await page.request.get('/api/rules')).json();
    const rule = rules.rules.find((r: { id: string }) => r.id === ruleId);
    expect(rule.amount).toBeCloseTo(-0.05, 8);

    const goals = await (await page.request.get('/api/goals')).json();
    const goal = goals.goals.find((g: { id: string }) => g.id === goalId);
    expect(goal.targetAmount).toBeCloseTo(0.6, 8);
    expect(goal.saved).toBeCloseTo(0.6, 8);
    expect(goal.progress).toBeCloseTo(1, 8);
    expect(goal.achieved).toBe(true);

    // Repeating the saved preference is a theme update, not another conversion.
    const repeatedRes = await page.request.put('/api/auth/appearance', {
      data: { theme: 'light', currency: 'USD', rate: 0.01 },
    });
    expect(repeatedRes.ok()).toBeTruthy();
    expect((await repeatedRes.json()).converted).toBe(false);

    const accountsAfter = await (await page.request.get('/api/accounts')).json();
    expect(accountsAfter.accounts[0].balance).toBeCloseTo(0.6, 8);
    const goalsAfter = await (await page.request.get('/api/goals')).json();
    expect(goalsAfter.goals[0].targetAmount).toBeCloseTo(0.6, 8);
  });
});
