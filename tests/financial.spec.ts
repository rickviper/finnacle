import { test, expect } from '@playwright/test';
import {
  createAccount,
  createCategory,
  createTransaction,
  signupAndLogin,
  uniqueEmail,
} from './helpers';

/** Read an account's balance and transaction list via the API. */
async function getAccountState(page: import('@playwright/test').Page, accountId: string) {
  const res = await page.request.get(`/api/accounts/${accountId}`);
  expect(res.ok()).toBeTruthy();
  const { account } = await res.json();
  const txRes = await page.request.get(`/api/transactions?accountId=${accountId}&limit=100`);
  const { transactions } = await txRes.json();
  return { account, transactions };
}

/** Assert balance === sum of signed posted transactions for the account. */
async function expectLedgerInvariant(
  page: import('@playwright/test').Page,
  accountId: string
) {
  const { account, transactions } = await getAccountState(page, accountId);
  const sum = transactions
    .filter((t: { pending: boolean }) => !t.pending)
    .reduce((acc: number, t: { amount: number }) => acc + t.amount, 0);
  expect(
    Math.round((account.balance - sum) * 100) / 100,
    'balance must equal the sum of its posted transactions'
  ).toBe(0);
  return { account, transactions };
}

test.describe('Financial integrity', () => {
  let email: string;

  test.beforeEach(async ({ page }) => {
    email = uniqueEmail('financial');
    await signupAndLogin(page, email, 'password123', 'Financial User');
  });

  test('editing an amount keeps the balance in step', async ({ page }) => {
    const accountId = await createAccount(page, 'Edit Account', 'CHECKING', 0);
    const categoryId = await createCategory(page, 'Edit Category');
    await createTransaction(page, accountId, categoryId, -100, 'Coffee');

    await expectLedgerInvariant(page, accountId);

    const { transactions } = await getAccountState(page, accountId);
    const txnId = transactions[0].id;

    // A PUT with only the amount (no pending field) must still be applied.
    const res = await page.request.put(`/api/transactions/${txnId}`, {
      data: { amount: -30 },
    });
    expect(res.ok()).toBeTruthy();

    const { account } = await expectLedgerInvariant(page, accountId);
    expect(account.balance).toBe(-30);
  });

  test('moving a transaction between accounts updates both balances', async ({
    page,
  }) => {
    const fromId = await createAccount(page, 'From Account', 'CHECKING', 0);
    const toId = await createAccount(page, 'To Account', 'CHECKING', 0);
    const categoryId = await createCategory(page, 'Move Category');
    await createTransaction(page, fromId, categoryId, -80, 'Groceries');

    const { transactions } = await getAccountState(page, fromId);
    const txnId = transactions[0].id;

    const res = await page.request.put(`/api/transactions/${txnId}`, {
      data: { accountId: toId },
    });
    expect(res.ok()).toBeTruthy();

    const { account: fromAccount } = await expectLedgerInvariant(page, fromId);
    const { account: toAccount } = await expectLedgerInvariant(page, toId);
    expect(fromAccount.balance).toBe(0);
    expect(toAccount.balance).toBe(-80);
  });

  test('pending to posted transitions move the balance exactly once', async ({
    page,
  }) => {
    const accountId = await createAccount(page, 'Pending Account', 'CHECKING', 0);
    const categoryId = await createCategory(page, 'Pending Category');
    await createTransaction(page, accountId, categoryId, -50, 'Hold', new Date().toISOString(), true);

    const { transactions } = await getAccountState(page, accountId);
    const txnId = transactions[0].id;

    const { account: before } = await getAccountState(page, accountId);
    expect(before.balance).toBe(0); // pending does not count

    // Post it.
    const res = await page.request.put(`/api/transactions/${txnId}`, {
      data: { pending: false },
    });
    expect(res.ok()).toBeTruthy();

    const { account: posted } = await expectLedgerInvariant(page, accountId);
    expect(posted.balance).toBe(-50);

    // And back to pending.
    const revert = await page.request.put(`/api/transactions/${txnId}`, {
      data: { pending: true },
    });
    expect(revert.ok()).toBeTruthy();

    const { account: reverted } = await expectLedgerInvariant(page, accountId);
    expect(reverted.balance).toBe(0);
  });

  test('deleting a transaction restores the previous balance', async ({
    page,
  }) => {
    const accountId = await createAccount(page, 'Delete Account', 'CHECKING', 0);
    const categoryId = await createCategory(page, 'Delete Category');
    await createTransaction(page, accountId, categoryId, -25, 'Snack');

    const { transactions } = await getAccountState(page, accountId);
    const txnId = transactions[0].id;

    const res = await page.request.delete(`/api/transactions/${txnId}`);
    expect(res.ok()).toBeTruthy();

    const { account } = await expectLedgerInvariant(page, accountId);
    expect(account.balance).toBe(0);
  });

  test('manual balance adjustments are recorded and excluded from expense reporting', async ({
    page,
  }) => {
    // Start from 0 so the ledger invariant (balance === sum of transactions)
    // holds - the opening balance set at creation has no backing transaction.
    const accountId = await createAccount(page, 'Adjust Account', 'CHECKING', 0);

    // Change the balance: an adjustment transaction must be created.
    const res = await page.request.put(`/api/accounts/${accountId}`, {
      data: { balance: 250 },
    });
    expect(res.ok()).toBeTruthy();

    const { account, transactions } = await expectLedgerInvariant(page, accountId);
    expect(account.balance).toBe(250);
    const adjustment = transactions.find(
      (t: { merchant: string | null }) => t.merchant === 'Balance Adjustment'
    );
    expect(adjustment).toBeTruthy();
    expect(adjustment.amount).toBe(250);

    // Reports must not count the adjustment as income.
    const reportRes = await page.request.post('/api/reports/transactions', {
      data: { type: 'summary' },
    });
    const { summary } = await reportRes.json();
    expect(summary.totalIncome).toBe(0);
  });
});
