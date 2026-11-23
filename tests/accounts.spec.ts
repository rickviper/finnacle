import { test, expect } from '@playwright/test';
import { uniqueEmail, signupAndLogin } from './helpers';

test.describe('Account CRUD', () => {
  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-accounts');
    await signupAndLogin(page, testEmail, 'password123', 'Test Accounts User');
  });

  test('can create an account via API', async ({ page }) => {
    const response = await page.request.post('/api/accounts', {
      data: {
        name: 'Test Checking Account',
        type: 'CHECKING',
        balance: 1500.50,
      },
    });
    
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.account).toBeDefined();
    expect(data.account.name).toBe('Test Checking Account');
    expect(data.account.type).toBe('CHECKING');
    expect(data.account.balance).toBe(1500.50);
    expect(data.account.currency).toBe('INR');
    expect(data.account.id).toBeTruthy();
  });

  test('can create account with different types via API', async ({ page }) => {
    const types = ['SAVINGS', 'CREDIT', 'INVESTMENT', 'LOAN', 'OTHER'];
    
    for (const type of types) {
      const response = await page.request.post('/api/accounts', {
        data: {
          name: `Test ${type} Account`,
          type,
          balance: 1000,
        },
      });
      
      expect(response.ok()).toBeTruthy();
      const data = await response.json();
      expect(data.account.type).toBe(type);
      expect(data.account.name).toBe(`Test ${type} Account`);
    }
  });

  test('can edit an account via API', async ({ page }) => {
    // Create account via API
    const createResponse = await page.request.post('/api/accounts', {
      data: {
        name: 'Test Edit Account',
        type: 'CHECKING',
        balance: 500,
      },
    });
    expect(createResponse.ok()).toBeTruthy();
    const created = await createResponse.json();
    const accountId = created.account.id;

    // Update the account
    const updateResponse = await page.request.put(`/api/accounts/${accountId}`, {
      data: {
        name: 'Test Edited Account',
        type: 'SAVINGS',
        balance: 2500.75,
      },
    });
    
    expect(updateResponse.ok()).toBeTruthy();
    const updated = await updateResponse.json();
    expect(updated.account.name).toBe('Test Edited Account');
    expect(updated.account.type).toBe('SAVINGS');
    expect(updated.account.balance).toBe(2500.75);
  });

  test('can delete an account via API', async ({ page }) => {
    // Create account via API
    const createResponse = await page.request.post('/api/accounts', {
      data: {
        name: 'Test Delete Account',
        type: 'CHECKING',
        balance: 100,
      },
    });
    expect(createResponse.ok()).toBeTruthy();
    const created = await createResponse.json();
    const accountId = created.account.id;

    // Delete the account
    const deleteResponse = await page.request.delete(`/api/accounts/${accountId}`);
    expect(deleteResponse.ok()).toBeTruthy();
    const deleteData = await deleteResponse.json();
    expect(deleteData.success).toBe(true);
    
    // Verify it's deleted
    const getResponse = await page.request.get(`/api/accounts/${accountId}`);
    expect(getResponse.status()).toBe(404);
  });

  test('prevents duplicate account names', async ({ page }) => {
    // Create first account
    const createResponse = await page.request.post('/api/accounts', {
      data: {
        name: 'Duplicate Test Account',
        type: 'CHECKING',
        balance: 100,
      },
    });
    expect(createResponse.ok()).toBeTruthy();

    // Try to create another with same name
    const duplicateResponse = await page.request.post('/api/accounts', {
      data: {
        name: 'Duplicate Test Account',
        type: 'SAVINGS',
        balance: 200,
      },
    });
    
    expect(duplicateResponse.status()).toBe(400);
    const errorData = await duplicateResponse.json();
    expect(errorData.error).toContain('already exists');
  });

  test('validates required fields', async ({ page }) => {
    // Test missing name
    const response1 = await page.request.post('/api/accounts', {
      data: {
        type: 'CHECKING',
        balance: 100,
      },
    });
    expect(response1.status()).toBe(400);
    const error1 = await response1.json();
    expect(error1.error).toContain('Invalid input');
    
    // Test invalid type
    const response2 = await page.request.post('/api/accounts', {
      data: {
        name: 'Test',
        type: 'INVALID',
        balance: 100,
      },
    });
    expect(response2.status()).toBe(400);
    
    // An unsupported currency code is rejected, never stored.
    const response3 = await page.request.post('/api/accounts', {
      data: {
        name: 'Test',
        type: 'CHECKING',
        balance: 100,
        currency: 'INVALID',
      },
    });
    expect(response3.status()).toBe(400);
  });

  test('accounts always use the ledger currency', async ({ page }) => {
    // The new user's ledger defaults to INR. An account created without a
    // currency is denominated in it, and one that asks for a different
    // currency is refused rather than silently mixed into totals.
    const created = await page.request.post('/api/accounts', {
      data: { name: 'Ledger Account', type: 'CHECKING', balance: 1000 },
    });
    expect(created.ok()).toBeTruthy();
    const createdData = await created.json();
    expect(createdData.account.currency).toBe('INR');

    const matching = await page.request.post('/api/accounts', {
      data: { name: 'Explicitly INR', type: 'SAVINGS', balance: 2000, currency: 'INR' },
    });
    expect(matching.ok()).toBeTruthy();

    const foreign = await page.request.post('/api/accounts', {
      data: { name: 'Foreign Account', type: 'CHECKING', balance: 1000, currency: 'EUR' },
    });
    expect(foreign.status()).toBe(400);
    const error = await foreign.json();
    expect(error.error).toContain('ledger currency (INR)');
  });

  test('account balance adjustment creates adjustment transaction', async ({ page }) => {
    // Create account with initial balance
    const createResponse = await page.request.post('/api/accounts', {
      data: {
        name: 'Test Balance Adjustment',
        type: 'CHECKING',
        balance: 1000,
      },
    });
    expect(createResponse.ok()).toBeTruthy();
    const created = await createResponse.json();
    const accountId = created.account.id;

    // Update balance to a different amount
    const updateResponse = await page.request.put(`/api/accounts/${accountId}`, {
      data: {
        balance: 1500, // Changed from 1000 to 1500
      },
    });
    
    expect(updateResponse.ok()).toBeTruthy();
    const updated = await updateResponse.json();
    expect(updated.account.balance).toBe(1500);
    
    // Verify adjustment transaction was created
    const transactionsResponse = await page.request.get(`/api/transactions?accountId=${accountId}`);
    expect(transactionsResponse.ok()).toBeTruthy();
    const transactionsData = await transactionsResponse.json();
    
    const adjustmentTxn = transactionsData.transactions?.find(
      (t: { merchant: string; amount: number }) => t.merchant === 'Balance Adjustment' && t.amount === 500
    );
    expect(adjustmentTxn).toBeDefined();
    expect(adjustmentTxn.amount).toBe(500);
    expect(adjustmentTxn.merchant).toBe('Balance Adjustment');
    expect(adjustmentTxn.notes).toBe('Manual balance correction');
  });
});