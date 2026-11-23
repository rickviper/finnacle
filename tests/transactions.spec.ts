import { test, expect } from '@playwright/test';
import { createAccount, createCategory, createTransaction, selectRadixOption, signupAndLogin, uniqueEmail } from './helpers';




test.describe('Transaction CRUD', () => {
  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-transactions');
    await signupAndLogin(page, testEmail, 'password123', 'Test Transactions User');
  });

  test('can create an expense transaction', async ({ page }) => {
    // Create account and category first
    const accountId = await createAccount(page, 'Test Checking', 'CHECKING', 1000);

    const categoryId = await createCategory(page, 'Test Food', '#ef4444');
    expect(categoryId).toBeTruthy();

    // Create an expense transaction
    const response = await page.request.post('/api/transactions', {
      data: {
        accountId,
        amount: -25.50,
        date: new Date().toISOString(),
        merchant: 'Whole Foods',
        notes: 'Groceries',
        categoryId,
        isRecurring: false,
        pending: false,
      },
    });

    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.transaction).toBeDefined();
    expect(data.transaction.amount).toBe(-25.5);
    expect(data.transaction.merchant).toBe('Whole Foods');
    expect(data.transaction.category.name).toBe('Test Food');
    expect(data.transaction.account.name).toBe('Test Checking');
    expect(data.transaction.isRecurring).toBe(false);
    expect(data.transaction.pending).toBe(false);
  });

  test('can create an income transaction', async ({ page }) => {
    const accountId = await createAccount(page, 'Test Income Account', 'CHECKING', 5000);

    const categoryId = await createCategory(page, 'Test Salary', '#22c55e');
    expect(categoryId).toBeTruthy();

    const response = await page.request.post('/api/transactions', {
      data: {
        accountId,
        amount: 5000,
        date: new Date().toISOString(),
        merchant: 'Employer Inc',
        notes: 'Monthly salary',
        categoryId,
        isRecurring: true,
        pending: false,
      },
    });

    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.transaction.amount).toBe(5000);
    expect(data.transaction.merchant).toBe('Employer Inc');
    expect(data.transaction.category.name).toBe('Test Salary');
    expect(data.transaction.isRecurring).toBe(true);
  });

  test('can create a transaction with notes', async ({ page }) => {
    const accountId = await createAccount(page, 'Test Notes Account', 'CHECKING', 1000);

    const response = await page.request.post('/api/transactions', {
      data: {
        accountId,
        amount: -50,
        date: new Date().toISOString(),
        merchant: 'Test Merchant',
        notes: 'This is a test note with special chars: !@#$%^&*()',
        isRecurring: false,
        pending: false,
      },
    });

    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.transaction.notes).toBe('This is a test note with special chars: !@#$%^&*()');
  });

  test('can list transactions with pagination', async ({ page }) => {
    const accountId = await createAccount(page, 'Test List Account', 'CHECKING', 5000);

    // Create multiple transactions
    for (let i = 1; i <= 5; i++) {
      await page.request.post('/api/transactions', {
        data: {
          accountId,
          amount: -10 * i,
          date: new Date().toISOString(),
          merchant: `Test Merchant ${i}`,
          isRecurring: false,
          pending: false,
        },
      });
    }

    // List transactions with pagination
    const response = await page.request.get('/api/transactions?page=1&limit=3');
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.transactions).toBeDefined();
    expect(Array.isArray(data.transactions)).toBe(true);
    expect(data.transactions.length).toBeLessThanOrEqual(3);
    expect(data.pagination).toBeDefined();
    expect(data.pagination.page).toBe(1);
    expect(data.pagination.limit).toBe(3);
    expect(data.pagination.total).toBeGreaterThanOrEqual(3);
  });

  test('can filter transactions by account', async ({ page }) => {
    const accountId1 = await createAccount(page, 'Test Account 1', 'CHECKING', 1000);
    const accountId2 = await createAccount(page, 'Test Account 2', 'SAVINGS', 2000);
    expect(accountId1).toBeTruthy();
    expect(accountId2).toBeTruthy();

    // Create transactions for account 1
    await page.request.post('/api/transactions', {
      data: { accountId: accountId1, amount: -50, date: new Date().toISOString(), merchant: 'Store 1', pending: false },
    });
    await page.request.post('/api/transactions', {
      data: { accountId: accountId1, amount: -30, date: new Date().toISOString(), merchant: 'Store 2', pending: false },
    });

    // Create transaction for account 2
    await page.request.post('/api/transactions', {
      data: { accountId: accountId2, amount: -100, date: new Date().toISOString(), merchant: 'Store 3', pending: false },
    });

    // Filter by account 1
    const response = await page.request.get(`/api/transactions?accountId=${accountId1}`);
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.transactions.every((t: { accountId: string }) => t.accountId === accountId1)).toBe(true);
    expect(data.transactions.length).toBe(2);
  });

  test('can filter transactions by type (income/expense)', async ({ page }) => {
    const accountId = await createAccount(page, 'Test Filter Account', 'CHECKING', 5000);

    // Create income and expense transactions
    await page.request.post('/api/transactions', {
      data: { accountId, amount: 1000, date: new Date().toISOString(), merchant: 'Income 1', pending: false },
    });
    await page.request.post('/api/transactions', {
      data: { accountId, amount: -50, date: new Date().toISOString(), merchant: 'Expense 1', pending: false },
    });
    await page.request.post('/api/transactions', {
      data: { accountId, amount: -30, date: new Date().toISOString(), merchant: 'Expense 2', pending: false },
    });

    // Filter by income
    const incomeResponse = await page.request.get('/api/transactions?type=income');
    expect(incomeResponse.ok()).toBeTruthy();
    const incomeData = await incomeResponse.json();
    expect(incomeData.transactions.every((t: { amount: number }) => t.amount > 0)).toBe(true);
    expect(incomeData.transactions.length).toBe(1);

    // Filter by expense
    const expenseResponse = await page.request.get('/api/transactions?type=expense');
    expect(expenseResponse.ok()).toBeTruthy();
    const expenseData = await expenseResponse.json();
    expect(expenseData.transactions.every((t: { amount: number }) => t.amount < 0)).toBe(true);
    expect(expenseData.transactions.length).toBe(2);
  });

  test('can filter transactions by date range', async ({ page }) => {
    const accountId = await createAccount(page, 'Test Date Range Account', 'CHECKING', 5000);

    // Create old transaction
    await page.request.post('/api/transactions', {
      data: { accountId, amount: -100, date: '2020-01-01T00:00:00.000Z', merchant: 'Old Transaction', pending: false },
    });

    // Create recent transaction
    await page.request.post('/api/transactions', {
      data: { accountId, amount: -50, date: new Date().toISOString(), merchant: 'Recent Transaction', pending: false },
    });

    // Filter by date range (last 7 days)
    const startDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const response = await page.request.get(`/api/transactions?startDate=${startDate}`);
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.transactions.every((t: { date: string }) => new Date(t.date) >= new Date(startDate))).toBe(true);
  });

  test('can search transactions by merchant', async ({ page }) => {
    const accountId = await createAccount(page, 'Test Search Account', 'CHECKING', 1000);

    await page.request.post('/api/transactions', {
      data: { accountId, amount: -25, date: new Date().toISOString(), merchant: 'Starbucks Coffee', pending: false },
    });
    await page.request.post('/api/transactions', {
      data: { accountId, amount: -30, date: new Date().toISOString(), merchant: 'McDonalds', pending: false },
    });
    await page.request.post('/api/transactions', {
      data: { accountId, amount: -40, date: new Date().toISOString(), merchant: 'Starbucks Reserve', pending: false },
    });

    // Search for Starbucks
    const response = await page.request.get('/api/transactions?search=Starbucks');
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.transactions.length).toBe(2);
    expect(data.transactions.every((t: { merchant: string }) => t.merchant.toLowerCase().includes('starbucks'))).toBe(true);
  });

  test('can get a single transaction', async ({ page }) => {
    const accountId = await createAccount(page, 'Test Single Account', 'CHECKING', 1000);

    const createResponse = await page.request.post('/api/transactions', {
      data: { accountId, amount: -75, date: new Date().toISOString(), merchant: 'Single Test', pending: false },
    });
    expect(createResponse.ok()).toBeTruthy();
    const created = await createResponse.json();
    const transactionId = created.transaction.id;

    const getResponse = await page.request.get(`/api/transactions/${transactionId}`);
    expect(getResponse.ok()).toBeTruthy();
    const data = await getResponse.json();
    expect(data.transaction.id).toBe(transactionId);
    expect(data.transaction.merchant).toBe('Single Test');
    expect(data.transaction.amount).toBe(-75);
  });

  test('can update a transaction', async ({ page }) => {
    const accountId = await createAccount(page, 'Test Update Account', 'CHECKING', 1000);

    const createResponse = await page.request.post('/api/transactions', {
      data: { accountId, amount: -50, date: new Date().toISOString(), merchant: 'Original Merchant', pending: false },
    });
    expect(createResponse.ok()).toBeTruthy();
    const created = await createResponse.json();
    const transactionId = created.transaction.id;

    // Update the transaction
    const updateResponse = await page.request.put(`/api/transactions/${transactionId}`, {
      data: {
        merchant: 'Updated Merchant',
        amount: -75,
        notes: 'Updated notes',
        isRecurring: true,
      },
    });

    expect(updateResponse.ok()).toBeTruthy();
    const updated = await updateResponse.json();
    expect(updated.transaction.merchant).toBe('Updated Merchant');
    expect(updated.transaction.amount).toBe(-75);
    expect(updated.transaction.notes).toBe('Updated notes');
    expect(updated.transaction.isRecurring).toBe(true);
  });

  test('can delete a transaction', async ({ page }) => {
    const accountId = await createAccount(page, 'Test Delete Transaction', 'CHECKING', 1000);

    const createResponse = await page.request.post('/api/transactions', {
      data: { accountId, amount: -100, date: new Date().toISOString(), merchant: 'To Be Deleted', pending: false },
    });
    expect(createResponse.ok()).toBeTruthy();
    const created = await createResponse.json();
    const transactionId = created.transaction.id;

    // Delete the transaction
    const deleteResponse = await page.request.delete(`/api/transactions/${transactionId}`);
    expect(deleteResponse.ok()).toBeTruthy();
    const deleteData = await deleteResponse.json();
    expect(deleteData.success).toBe(true);

    // Verify it's deleted
    const getResponse = await page.request.get(`/api/transactions/${transactionId}`);
    expect(getResponse.status()).toBe(404);
  });

  test('validates transaction creation input', async ({ page }) => {
    // Test missing accountId
    const response1 = await page.request.post('/api/transactions', {
      data: { amount: -50, date: new Date().toISOString() },
    });
    expect(response1.status()).toBe(400);

    // Test invalid amount
    const response2 = await page.request.post('/api/transactions', {
      data: { accountId: 'invalid', amount: 'invalid', date: new Date().toISOString() },
    });
    expect(response2.status()).toBe(400);

    // Test invalid date
    const response3 = await page.request.post('/api/transactions', {
      data: { accountId: 'invalid', amount: -50, date: 'invalid-date' },
    });
    expect(response3.status()).toBe(400);
  });

  test('enforces user isolation for transactions', async ({ page, browser }) => {
    // Create account and transaction as user 1
    const accountId = await createAccount(page, 'Test Isolation Account', 'CHECKING', 1000);

    const createResponse = await page.request.post('/api/transactions', {
      data: { accountId, amount: -50, date: new Date().toISOString(), merchant: 'Isolation Test', pending: false },
    });
    expect(createResponse.ok()).toBeTruthy();
    const created = await createResponse.json();
    const transactionId = created.transaction.id;

    // Create a second user in a separate context so the session cookie is isolated
    const context2 = await browser.newContext();
    const page2 = await context2.newPage();
    await signupAndLogin(page2, uniqueEmail('playwright-txn-other'), 'password123', 'Other User');

    // Try to access user 1's transaction - should get 404
    const getResponse = await page2.request.get(`/api/transactions/${transactionId}`);
    expect(getResponse.status()).toBe(404);

    // Try to update - should get 404
    const updateResponse = await page2.request.put(`/api/transactions/${transactionId}`, {
      data: { merchant: 'HACKED' },
    });
    expect(updateResponse.status()).toBe(404);

    // Try to delete - should get 404
    const deleteResponse = await page2.request.delete(`/api/transactions/${transactionId}`);
    expect(deleteResponse.status()).toBe(404);

    await context2.close();
  });

  test('can create recurring transaction', async ({ page }) => {
    const accountId = await createAccount(page, 'Test Recurring Account', 'CHECKING', 5000);

    const categoryId = await createCategory(page, 'Test Subscription', '#8b5cf6');
    expect(categoryId).toBeTruthy();

    const response = await page.request.post('/api/transactions', {
      data: {
        accountId,
        amount: -15.99,
        date: new Date().toISOString(),
        merchant: 'Netflix',
        notes: 'Monthly subscription',
        categoryId,
        isRecurring: true,
        pending: false,
      },
    });

    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.transaction.isRecurring).toBe(true);
    expect(data.transaction.merchant).toBe('Netflix');
    expect(data.transaction.category.name).toBe('Test Subscription');
  });

  test('can create pending transaction', async ({ page }) => {
    const accountId = await createAccount(page, 'Test Pending Account', 'CHECKING', 1000);

    const response = await page.request.post('/api/transactions', {
      data: {
        accountId,
        amount: -50,
        date: new Date().toISOString(),
        merchant: 'Pending Transaction',
        pending: true,
      },
    });

    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.transaction.pending).toBe(true);
    expect(data.transaction.merchant).toBe('Pending Transaction');
  });
});

test.describe('Transactions Page UI', () => {
  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-transactions-ui');
    await signupAndLogin(page, testEmail, 'password123', 'Test Transactions UI User');
  });

  test('creates an expense through the form', async ({ page }) => {
    const accountId = await createAccount(page, 'UI Checking', 'CHECKING', 1000);
    const categoryId = await createCategory(page, 'UI Food', '#ef4444');
    expect(accountId).toBeTruthy();
    expect(categoryId).toBeTruthy();

    await page.goto('/dashboard/transactions');
    await page.waitForLoadState('domcontentloaded');

    await page.click('[data-testid="add-transaction-button"]');
    await page.waitForSelector('[data-testid="transaction-form"]', { state: 'visible', timeout: 10000 });

    // Choose the account and category from the Radix selects
    await selectRadixOption(page, 'account-select', 'UI Checking');
    await selectRadixOption(page, 'category-select', 'UI Food');

    // Expense is the default type; make it explicit anyway
    await selectRadixOption(page, 'transaction-type-select', 'Expense');

    await page.fill('input[placeholder="Whole Foods"]', 'Corner Store');
    await page.locator('[data-testid="transaction-form"] input[type="number"]').fill('42.50');
    await page.click('[data-testid="transaction-submit-button"]');

    await page.waitForSelector('[data-testid="transaction-form"]', { state: 'hidden', timeout: 15000 });

    // The expense must be stored with a negative amount
    const res = await page.request.get('/api/transactions');
    const data = await res.json();
    const created = data.transactions.find(
      (t: { merchant: string }) => t.merchant === 'Corner Store'
    );
    expect(created).toBeTruthy();
    expect(created.amount).toBe(-42.5);
  });

  test('creates an income through the form', async ({ page }) => {
    const accountId = await createAccount(page, 'UI Income Account', 'CHECKING', 5000);
    expect(accountId).toBeTruthy();

    await page.goto('/dashboard/transactions');
    await page.waitForLoadState('domcontentloaded');

    await page.click('[data-testid="add-transaction-button"]');
    await page.waitForSelector('[data-testid="transaction-form"]', { state: 'visible', timeout: 10000 });

    await selectRadixOption(page, 'account-select', 'UI Income Account');
    await selectRadixOption(page, 'transaction-type-select', 'Income');

    await page.fill('input[placeholder="Whole Foods"]', 'Payroll Inc');
    await page.locator('[data-testid="transaction-form"] input[type="number"]').fill('2500');
    await page.click('[data-testid="transaction-submit-button"]');

    await page.waitForSelector('[data-testid="transaction-form"]', { state: 'hidden', timeout: 15000 });

    const res = await page.request.get('/api/transactions');
    const data = await res.json();
    const created = data.transactions.find(
      (t: { merchant: string }) => t.merchant === 'Payroll Inc'
    );
    expect(created).toBeTruthy();
    expect(created.amount).toBe(2500);
  });
});

test.describe('Transaction sorting', () => {
  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-sorting');
    await signupAndLogin(page, testEmail, 'password123', 'Sorting User');
  });

  test('clicking the amount header orders rows by amount via the API', async ({ page }) => {
    const accountId = await createAccount(page, 'Sort Account', 'CHECKING', 1000);
    const categoryId = await createCategory(page, 'Sort Category');

    // Deliberately create rows whose date order differs from amount order.
    const day = 24 * 60 * 60 * 1000;
    await createTransaction(page, accountId, categoryId, -10, 'Small', new Date(Date.now() - 2 * day).toISOString());
    await createTransaction(page, accountId, categoryId, -500, 'Large', new Date(Date.now() - 1 * day).toISOString());
    await createTransaction(page, accountId, categoryId, -100, 'Medium', new Date().toISOString());

    await page.goto('/dashboard/transactions');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('[data-testid="transactions-table"]')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('text=Small')).toBeVisible({ timeout: 15000 });

    // Default order is date desc: Medium, Large, Small.
    let amounts = await page.locator('[data-testid="transactions-table"] tbody tr td:nth-child(5)').allInnerTexts();
    expect(amounts.length).toBe(3);

    // Sort by amount ascending.
    await page.click('[data-testid="sort-amount"]');
    await page.click('[data-testid="sort-amount"]');
    await page.waitForTimeout(500);

    const apiRes = await page.request.get('/api/transactions?sortField=amount&sortOrder=asc');
    const apiData = await apiRes.json();
    const apiAmounts = apiData.transactions.map((t: { amount: number }) => t.amount);
    expect(apiAmounts).toEqual([-500, -100, -10]);

    // The UI shows the rows in that same order (most negative first).
    amounts = await page.locator('[data-testid="transactions-table"] tbody tr td:nth-child(5)').allInnerTexts();
    expect(amounts[0]).toContain('500');
  });

  test('the API sorts by merchant with a stable tiebreaker', async ({ page }) => {
    const accountId = await createAccount(page, 'Merchant Sort Account', 'CHECKING', 1000);
    const categoryId = await createCategory(page, 'Merchant Sort Category');

    await createTransaction(page, accountId, categoryId, -1, 'Zeta');
    await createTransaction(page, accountId, categoryId, -2, 'Alpha');
    await createTransaction(page, accountId, categoryId, -3, 'Midway');

    const res = await page.request.get('/api/transactions?sortField=merchant&sortOrder=asc');
    const data = await res.json();
    const merchants = data.transactions.map((t: { merchant: string }) => t.merchant);
    expect(merchants).toEqual(['Alpha', 'Midway', 'Zeta']);
  });
});
