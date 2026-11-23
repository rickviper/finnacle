import { test, expect } from '@playwright/test';
import {
  createAccount,
  selectRadixOption,
  signupAndLogin,
  uniqueEmail,
} from './helpers';

test.describe('Savings goals', () => {
  test('progress comes from the funding account balance', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('goal-progress'), 'password123', 'Goal User');
    const accountId = await createAccount(page, 'Savings Pot', 'SAVINGS', 25000);

    await page.goto('/dashboard/goals');
    await expect(page.getByTestId('add-goal-button')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('add-goal-button').click();

    await page.getByTestId('goal-name').fill('Emergency fund');
    await page.getByTestId('goal-target').fill('100000');
    await selectRadixOption(page, 'goal-account', 'Savings Pot');
    await page.getByTestId('goal-submit').click();

    const card = page.locator('[data-testid^="goal-card-"]').first();
    await expect(card).toBeVisible({ timeout: 15000 });
    await expect(card).toContainText('Emergency fund');
    await expect(card).toContainText('Funded by Savings Pot');
    await expect(card).toContainText('25%');
    await expect(card).toContainText('₹25,000.00');
    await expect(card).toContainText('of ₹100,000.00');
    await expect(card).toContainText('₹75,000.00 to go.');

    // Reaching the target flips the card without touching the goal itself.
    const update = await page.request.put(`/api/accounts/${accountId}`, {
      data: { balance: 100000 },
    });
    expect(update.ok()).toBeTruthy();

    await page.reload();
    const reached = page.locator('[data-testid^="goal-card-"]').first();
    await expect(reached).toContainText('Reached', { timeout: 15000 });
    await expect(reached).toContainText('100%');
    await expect(reached).toContainText('Target reached.');
  });

  test('a target of zero is rejected before saving', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('goal-validation'), 'password123', 'Goal User');
    await createAccount(page, 'Validation Account', 'SAVINGS', 1000);

    await page.goto('/dashboard/goals');
    await page.getByTestId('add-goal-button').click();
    await page.getByTestId('goal-name').fill('Zero goal');
    await page.getByTestId('goal-target').fill('0');
    await selectRadixOption(page, 'goal-account', 'Validation Account');
    await page.getByTestId('goal-submit').click();

    await expect(page.getByText('Target must be greater than zero')).toBeVisible({
      timeout: 10000,
    });
    // The dialog stays open and nothing was created.
    await expect(page.getByTestId('goal-submit')).toBeVisible();
    const list = await page.request.get('/api/goals');
    expect((await list.json()).goals).toHaveLength(0);
  });

  test('a goal can be edited and deleted', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('goal-crud'), 'password123', 'Goal User');
    const accountId = await createAccount(page, 'Holiday Account', 'SAVINGS', 25000);

    const created = await page.request.post('/api/goals', {
      data: { name: 'Trip', targetAmount: 100000, accountId },
    });
    expect(created.ok()).toBeTruthy();
    await expect
      .poll(async () => (await (await page.request.get('/api/goals')).json()).goals.length)
      .toBe(1);

    await page.goto('/dashboard/goals');
    const card = page.locator('[data-testid^="goal-card-"]').first();
    await expect(card).toContainText('Trip', { timeout: 15000 });

    await card.locator('[data-testid^="goal-edit-"]').click();
    await page.getByTestId('goal-name').fill('Long trip');
    await page.getByTestId('goal-target').fill('50000');
    await page.getByTestId('goal-submit').click();

    await expect(page.getByText('Goal updated')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('[data-testid^="goal-card-"]').first()).toContainText('Long trip');
    await expect(page.locator('[data-testid^="goal-card-"]').first()).toContainText('50%');

    page.once('dialog', (dialog) => dialog.accept());
    await page.locator('[data-testid^="goal-delete-"]').first().click();
    await expect(page.getByTestId('goals-empty')).toBeVisible({ timeout: 15000 });

    // The funding account is untouched by deleting the goal.
    const accounts = await (await page.request.get('/api/accounts')).json();
    expect(accounts.accounts[0].balance).toBe(25000);
  });

  test('another user cannot read or change a goal', async ({ browser }) => {
    const context1 = await browser.newContext();
    const context2 = await browser.newContext();
    const page1 = await context1.newPage();
    const page2 = await context2.newPage();

    try {
      await signupAndLogin(page1, uniqueEmail('goal-owner'), 'password123', 'Owner');
      const accountId = await createAccount(page1, 'Owner Savings', 'SAVINGS', 5000);
      const created = await page1.request.post('/api/goals', {
        data: { name: 'Private goal', targetAmount: 20000, accountId },
      });
      expect(created.ok()).toBeTruthy();
      const goalId = (await created.json()).goal.id;

      await signupAndLogin(page2, uniqueEmail('goal-other'), 'password123', 'Other');

      const list = await page2.request.get('/api/goals');
      expect((await list.json()).goals).toHaveLength(0);

      const update = await page2.request.put(`/api/goals/${goalId}`, {
        data: { name: 'Hijacked' },
      });
      expect(update.status()).toBe(404);

      const remove = await page2.request.delete(`/api/goals/${goalId}`);
      expect(remove.status()).toBe(404);

      // A goal cannot be funded by an account the caller does not own.
      const foreign = await page2.request.post('/api/goals', {
        data: { name: 'Wrong account', targetAmount: 1000, accountId },
      });
      expect(foreign.status()).toBe(400);
    } finally {
      await context1.close();
      await context2.close();
    }
  });
});
