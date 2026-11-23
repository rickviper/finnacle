import { test, expect } from '@playwright/test';
import {
  signupAndLogin,
  createAccount,
  createTransfer,
  selectRadixOption,
  uniqueEmail,
} from './helpers';

test.describe('Account transfers', () => {
  test('creating a transfer posts both legs and moves both balances', async ({ page }) => {
    const email = uniqueEmail('transfer-create');
    await signupAndLogin(page, email, 'Password123!', 'Transfer Creator');

    const fromId = await createAccount(page, 'Transfer Source', 'CHECKING', 500);
    const toId = await createAccount(page, 'Transfer Destination', 'SAVINGS', 200);

    await page.goto('/dashboard/transactions');
    await page.click('[data-testid="add-transfer-button"]');
    await expect(page.locator('[data-testid="transfer-form"]')).toBeVisible();

    await selectRadixOption(page, 'transfer-from-select', 'Transfer Source');
    await selectRadixOption(page, 'transfer-to-select', 'Transfer Destination');
    await page.fill('[data-testid="transfer-form"] input[type="number"]', '150');
    await page.click('[data-testid="transfer-submit-button"]');

    // Both legs appear in the list.
    await expect(page.getByText('Transfer to Transfer Destination')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Transfer from Transfer Source')).toBeVisible();

    // Balances moved on both sides: 500 - 150 and 200 + 150.
    const res = await page.request.get('/api/accounts');
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    const from = data.accounts.find((a: { id: string }) => a.id === fromId);
    const to = data.accounts.find((a: { id: string }) => a.id === toId);
    expect(from.balance).toBeCloseTo(350, 2);
    expect(to.balance).toBeCloseTo(350, 2);
  });

  test('transfers are excluded from income and expense but get their own filter', async ({ page }) => {
    const email = uniqueEmail('transfer-filter');
    await signupAndLogin(page, email, 'Password123!', 'Transfer Filterer');

    const fromId = await createAccount(page, 'Wallet Account', 'CHECKING', 300);
    const toId = await createAccount(page, 'Bank Account', 'SAVINGS', 100);
    expect(await createTransfer(page, fromId, toId, 120)).toBeTruthy();

    await page.goto('/dashboard/transactions');
    await expect(page.getByText('Transfer from Wallet Account')).toBeVisible({ timeout: 15000 });

    // The Income filter must not show the incoming leg of the transfer.
    await selectRadixOption(page, 'transactions-type-filter', 'Income');
    await expect(page.getByText('No transactions found')).toBeVisible();

    await selectRadixOption(page, 'transactions-type-filter', 'Expense');
    await expect(page.getByText('No transactions found')).toBeVisible();

    await selectRadixOption(page, 'transactions-type-filter', 'Transfers');
    await expect(page.getByText('Transfer to Bank Account')).toBeVisible();
    await expect(page.getByText('Transfer from Wallet Account')).toBeVisible();
  });

  test('the dashboard counts a transfer as neither income nor expense', async ({ page }) => {
    const email = uniqueEmail('transfer-dashboard');
    await signupAndLogin(page, email, 'Password123!', 'Transfer Dashboard');

    const fromId = await createAccount(page, 'Cash Account', 'CHECKING', 400);
    const toId = await createAccount(page, 'Stash Account', 'SAVINGS', 50);
    expect(await createTransfer(page, fromId, toId, 90)).toBeTruthy();

    await page.goto('/dashboard');
    await expect(page.locator('[data-testid="stat-value-Income (This Month)"]')).toHaveText('₹0.00', { timeout: 15000 });
    await expect(page.locator('[data-testid="stat-value-Expenses (This Month)"]')).toHaveText('₹0.00');
  });

  test('deleting one leg removes the whole transfer and restores both balances', async ({ page }) => {
    const email = uniqueEmail('transfer-delete');
    await signupAndLogin(page, email, 'Password123!', 'Transfer Deleter');

    const fromId = await createAccount(page, 'Origin Account', 'CHECKING', 600);
    const toId = await createAccount(page, 'Target Account', 'SAVINGS', 100);
    expect(await createTransfer(page, fromId, toId, 200)).toBeTruthy();

    await page.goto('/dashboard/transactions');
    await expect(page.getByText('Transfer from Origin Account')).toBeVisible({ timeout: 15000 });

    page.once('dialog', (dialog) => dialog.accept());
    await page.click('button[aria-label="Delete transfer from Origin Account"]');

    // Both legs disappear.
    await expect(page.getByText('No transactions found')).toBeVisible({ timeout: 15000 });

    const res = await page.request.get('/api/accounts');
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    const from = data.accounts.find((a: { id: string }) => a.id === fromId);
    const to = data.accounts.find((a: { id: string }) => a.id === toId);
    expect(from.balance).toBeCloseTo(600, 2);
    expect(to.balance).toBeCloseTo(100, 2);
  });

  test('a transfer leg cannot be edited', async ({ page }) => {
    const email = uniqueEmail('transfer-noedit');
    await signupAndLogin(page, email, 'Password123!', 'Transfer Editor');

    const fromId = await createAccount(page, 'A Account', 'CHECKING', 500);
    const toId = await createAccount(page, 'B Account', 'SAVINGS', 100);
    expect(await createTransfer(page, fromId, toId, 60)).toBeTruthy();

    await page.goto('/dashboard/transactions');
    await expect(page.getByText('Transfer from A Account')).toBeVisible({ timeout: 15000 });

    // Transfer rows offer no edit button, only delete.
    await expect(page.getByRole('button', { name: /Edit transaction/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Delete transfer from A Account/ })).toHaveCount(1);
  });
});
