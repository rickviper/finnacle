import { test, expect } from '@playwright/test';
import {
  createAccount,
  createCategory,
  signupAndLogin,
  uniqueEmail,
} from './helpers';

const IMPORT_ROW = {
  date: '2026-01-15',
  merchant: 'Scoped Coffee',
  amount: -5,
  pending: false,
};

test.describe('Import ownership and deduplication', () => {
  test('rejects a category owned by another user without writing anything', async ({
    page,
  }) => {
    await signupAndLogin(
      page,
      uniqueEmail('import-owner-a'),
      'password123',
      'Import Owner A'
    );
    const foreignCategoryId = await createCategory(page, 'Owner A Private Category');

    await signupAndLogin(
      page,
      uniqueEmail('import-owner-b'),
      'password123',
      'Import Owner B'
    );
    const accountId = await createAccount(page, 'Owner B Account', 'CHECKING', 0);

    const res = await page.request.post('/api/sync/import', {
      data: {
        accountId,
        transactions: [{ ...IMPORT_ROW, categoryId: foreignCategoryId }],
      },
    });
    expect(res.status()).toBe(404);

    const transactions = await (
      await page.request.get(`/api/transactions?accountId=${accountId}`)
    ).json();
    expect(transactions.pagination.total).toBe(0);
    const account = await (await page.request.get(`/api/accounts/${accountId}`)).json();
    expect(account.account.balance).toBe(0);
  });

  test('deduplicates within a batch and scopes existing hashes to the account', async ({
    page,
  }) => {
    await signupAndLogin(
      page,
      uniqueEmail('import-dedup'),
      'password123',
      'Import Dedup User'
    );
    const accountA = await createAccount(page, 'Import Account A', 'CHECKING', 0);
    const accountB = await createAccount(page, 'Import Account B', 'CHECKING', 0);

    const first = await page.request.post('/api/sync/import', {
      data: {
        accountId: accountA,
        transactions: [IMPORT_ROW, IMPORT_ROW],
      },
    });
    expect(first.ok()).toBeTruthy();
    expect(await first.json()).toMatchObject({ imported: 1, duplicates: 1 });

    const accountATransactions = await (
      await page.request.get(`/api/transactions?accountId=${accountA}`)
    ).json();
    expect(accountATransactions.pagination.total).toBe(1);
    const accountAAfter = await (
      await page.request.get(`/api/accounts/${accountA}`)
    ).json();
    expect(accountAAfter.account.balance).toBe(-5);

    // The same derived hash on another account is a separate transaction.
    const otherAccount = await page.request.post('/api/sync/import', {
      data: { accountId: accountB, transactions: [IMPORT_ROW] },
    });
    expect(otherAccount.ok()).toBeTruthy();
    expect(await otherAccount.json()).toMatchObject({ imported: 1, duplicates: 0 });

    // Reimporting it into the original account is still a duplicate.
    const repeated = await page.request.post('/api/sync/import', {
      data: { accountId: accountA, transactions: [IMPORT_ROW] },
    });
    expect(repeated.ok()).toBeTruthy();
    expect(await repeated.json()).toMatchObject({ imported: 0, duplicates: 1 });

    const finalA = await (await page.request.get(`/api/accounts/${accountA}`)).json();
    const finalB = await (await page.request.get(`/api/accounts/${accountB}`)).json();
    expect(finalA.account.balance).toBe(-5);
    expect(finalB.account.balance).toBe(-5);
  });

  test('maps category names and rejects malformed amount strings', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('import-fields'), 'password123', 'Import Fields');
    const accountId = await createAccount(page, 'Import Fields Account', 'CHECKING', 0);
    const categoryId = await createCategory(page, 'CSV Dining');

    const response = await page.request.post('/api/sync/import', {
      multipart: {
        file: {
          name: 'fields.csv',
          mimeType: 'text/csv',
          buffer: Buffer.from(`Date,Description,Amount,Category
2026-01-15,Valid Category,10.00,CSV Dining
2026-01-15,Bad Code,100USD,
2026-01-16,Bad Decimal,12.34.56,`),
        },
        accountId,
      },
    });
    expect(response.ok()).toBeTruthy();
    expect(await response.json()).toMatchObject({
      imported: 1,
      duplicates: 0,
      skipped: 2,
    });

    const transactions = await (
      await page.request.get(`/api/transactions?accountId=${accountId}`)
    ).json();
    expect(transactions.pagination.total).toBe(1);
    expect(transactions.transactions[0].merchant).toBe('Valid Category');
    expect(transactions.transactions[0].category?.id).toBe(categoryId);
    const account = await (await page.request.get(`/api/accounts/${accountId}`)).json();
    expect(account.account.balance).toBe(10);
  });
});
