import { test, expect, Page } from '@playwright/test';
import {
  createAccount,
  createCategory,
  createRecurringRule,
  createTransaction,
  signupAndLogin,
  uniqueEmail,
} from './helpers';

async function expectLedgerToReconcile(page: Page, accountId: string) {
  const account = await (await page.request.get(`/api/accounts/${accountId}`)).json();
  const ledger = await (
    await page.request.get(`/api/transactions?accountId=${accountId}&limit=100`)
  ).json();
  const sum = ledger.transactions
    .filter((txn: { pending: boolean }) => !txn.pending)
    .reduce((total: number, txn: { amount: number }) => total + txn.amount, 0);
  expect(account.account.balance).toBeCloseTo(sum, 8);
  return account.account.balance;
}

test.describe('Concurrent financial writes', () => {
  test('parallel transaction edits leave the balance equal to the ledger', async ({
    page,
  }) => {
    await signupAndLogin(
      page,
      uniqueEmail('concurrent-edits'),
      'password123',
      'Concurrent Edit User'
    );
    const accountId = await createAccount(page, 'Concurrent Edit Account', 'CHECKING', 0);
    const categoryId = await createCategory(page, 'Concurrent Edit Category');

    for (let iteration = 0; iteration < 4; iteration++) {
      expect(
        await createTransaction(
          page,
          accountId,
          categoryId,
          100,
          `Concurrent Edit ${iteration}`
        )
      ).toBe(true);
      const listed = await (
        await page.request.get(`/api/transactions?accountId=${accountId}&limit=100`)
      ).json();
      const transaction = listed.transactions.find(
        (txn: { merchant: string }) => txn.merchant === `Concurrent Edit ${iteration}`
      );

      const responses = await Promise.all([
        page.request.put(`/api/transactions/${transaction.id}`, { data: { amount: 150 } }),
        page.request.put(`/api/transactions/${transaction.id}`, { data: { amount: 200 } }),
      ]);
      expect(responses.every((res) => res.ok())).toBe(true);
      await expectLedgerToReconcile(page, accountId);
    }
  });

  test('an adjustment and a new transaction cannot calculate from stale balances', async ({
    page,
  }) => {
    await signupAndLogin(
      page,
      uniqueEmail('concurrent-adjustment'),
      'password123',
      'Concurrent Adjustment User'
    );
    const accountId = await createAccount(page, 'Concurrent Adjustment Account', 'CHECKING', 0);

    const [adjustment, creation] = await Promise.all([
      page.request.put(`/api/accounts/${accountId}`, { data: { balance: 100 } }),
      page.request.post('/api/transactions', {
        data: {
          accountId,
          amount: 50,
          date: new Date().toISOString(),
          merchant: 'Concurrent Deposit',
          pending: false,
        },
      }),
    ]);
    expect(adjustment.ok()).toBe(true);
    expect(creation.ok()).toBe(true);

    const balance = await expectLedgerToReconcile(page, accountId);
    // Either order is valid: adjustment then deposit, or deposit then adjustment.
    expect([100, 150]).toContain(balance);
  });

  test('parallel dashboard requests materialize one recurring occurrence', async ({
    page,
  }) => {
    await signupAndLogin(
      page,
      uniqueEmail('concurrent-recurring'),
      'password123',
      'Concurrent Recurring User'
    );
    const accountId = await createAccount(page, 'Concurrent Recurring Account', 'CHECKING', 0);
    const categoryId = await createCategory(page, 'Concurrent Recurring Category');
    const due = new Date();
    due.setDate(due.getDate() - 3);
    await createRecurringRule(
      page,
      'PARALLEL RECURRING',
      categoryId,
      accountId,
      -10,
      'MONTHLY',
      due.toISOString()
    );

    const responses = await Promise.all(
      Array.from({ length: 4 }, () => page.request.get('/api/dashboard'))
    );
    expect(responses.every((res) => res.ok())).toBe(true);

    const transactions = await (
      await page.request.get('/api/transactions?search=PARALLEL%20RECURRING&limit=100')
    ).json();
    expect(transactions.pagination.total).toBe(1);
    expect(transactions.transactions[0].amount).toBe(-10);
    await expectLedgerToReconcile(page, accountId);
  });

  test('parallel identical imports commit only one row', async ({ page }) => {
    await signupAndLogin(
      page,
      uniqueEmail('concurrent-import'),
      'password123',
      'Concurrent Import User'
    );
    const accountId = await createAccount(page, 'Concurrent Import Account', 'CHECKING', 0);
    const row = {
      date: '2026-02-01',
      merchant: 'Parallel Import',
      amount: -5,
      pending: false,
    };

    const responses = await Promise.all([
      page.request.post('/api/sync/import', {
        data: { accountId, transactions: [row] },
      }),
      page.request.post('/api/sync/import', {
        data: { accountId, transactions: [row] },
      }),
    ]);
    expect(responses.every((res) => res.ok())).toBe(true);
    const results = await Promise.all(responses.map((res) => res.json()));
    expect(results.map((r) => r.imported).sort()).toEqual([0, 1]);

    const transactions = await (
      await page.request.get(`/api/transactions?accountId=${accountId}`)
    ).json();
    expect(transactions.pagination.total).toBe(1);
    await expectLedgerToReconcile(page, accountId);
  });
});
