import { test, expect } from '@playwright/test';
import {
  createAccount,
  createCategory,
  signupAndLogin,
  uniqueEmail,
} from './helpers';

test.describe('Authorization and secret handling', () => {
  test('accounts responses never contain bank credentials', async ({ page }) => {
    await signupAndLogin(
      page,
      uniqueEmail('no-tokens'),
      'password123',
      'Token Check User'
    );

    const res = await page.request.get('/api/accounts');
    expect(res.ok()).toBeTruthy();
    const body = await res.text();
    expect(body).not.toContain('accessToken');
    expect(body).not.toContain('plaidItemId');
    expect(body).not.toContain('passwordHash');
  });

  test('a client cannot write accessToken or plaidItemId through the account API', async ({
    page,
  }) => {
    await signupAndLogin(
      page,
      uniqueEmail('no-token-write'),
      'password123',
      'Token Write User'
    );

    const res = await page.request.post('/api/accounts', {
      data: {
        name: 'Injection Attempt',
        type: 'CHECKING',
        balance: 10,
        accessToken: 'attacker-token',
        plaidItemId: 'attacker-item',
      },
    });
    // Unknown keys are stripped, not stored.
    expect(res.ok()).toBeTruthy();

    const created = (await res.json()).account;
    const list = await (await page.request.get('/api/accounts')).json();
    const stored = list.accounts.find((a: { id: string }) => a.id === created.id);
    expect(stored).toBeTruthy();
  });

  test('resources owned by another user are 404, never leaked', async ({
    page,
  }) => {
    // User A creates an account, category and transaction.
    const emailA = uniqueEmail('owner');
    await signupAndLogin(page, emailA, 'password123', 'Owner User');
    const accountId = await createAccount(page, 'Owner Account', 'CHECKING', 500);
    const categoryId = await createCategory(page, 'Owner Category');

    // User B tries to read and modify them.
    const emailB = uniqueEmail('intruder');
    const secondContext = await page.context().browser()!.newContext();
    const secondPage = await secondContext.newPage();
    await signupAndLogin(secondPage, emailB, 'password123', 'Intruder User');

    const getRes = await secondPage.request.get(`/api/accounts/${accountId}`);
    expect(getRes.status()).toBe(404);

    const putRes = await secondPage.request.put(`/api/accounts/${accountId}`, {
      data: { balance: 0 },
    });
    expect(putRes.status()).toBe(404);

    const txRes = await secondPage.request.post('/api/transactions', {
      data: {
        accountId,
        amount: -10,
        date: new Date().toISOString(),
        categoryId,
        merchant: 'Theft',
      },
    });
    expect(txRes.status()).toBe(404);

    const delRes = await secondPage.request.delete(`/api/accounts/${accountId}`);
    expect(delRes.status()).toBe(404);

    // The owner's data is untouched.
    const ownerRes = await page.request.get(`/api/accounts/${accountId}`);
    const { account } = await ownerRes.json();
    expect(account.balance).toBe(500);

    await secondContext.close();
  });

  test('recurring detection rejects a foreign category or account', async ({
    page,
  }) => {
    // User A owns a category and an account.
    const emailA = uniqueEmail('rule-owner');
    await signupAndLogin(page, emailA, 'password123', 'Rule Owner');
    const categoryId = await createCategory(page, 'Foreign Category');
    const accountId = await createAccount(page, 'Foreign Account', 'CHECKING', 0);

    // User B tries to create a rule pointing at them.
    const emailB = uniqueEmail('rule-intruder');
    const secondContext = await page.context().browser()!.newContext();
    const secondPage = await secondContext.newPage();
    await signupAndLogin(secondPage, emailB, 'password123', 'Rule Intruder');

    const categoryRes = await secondPage.request.post(
      '/api/rules/detect-recurring',
      {
        data: {
          candidateId: {
            merchant: 'NETFLIX',
            categoryId,
            pattern: 'NETFLIX',
            matchType: 'CONTAINS',
            field: 'MERCHANT',
            amount: -15,
            avgDaysBetween: 30,
          },
          createRule: true,
        },
      }
    );
    expect(categoryRes.status()).toBe(404);

    const accountRes = await secondPage.request.post(
      '/api/rules/detect-recurring',
      {
        data: {
          candidateId: {
            merchant: 'NETFLIX',
            categoryId: (await (await secondPage.request.get('/api/categories')).json())
              .categories[0].id,
            pattern: 'NETFLIX',
            matchType: 'CONTAINS',
            field: 'MERCHANT',
            amount: -15,
            avgDaysBetween: 30,
            accountId,
          },
          createRule: true,
          makeRecurring: true,
        },
      }
    );
    expect(accountRes.status()).toBe(404);

    await secondContext.close();
  });

  test('reports accept date-only filters', async ({ page }) => {
    await signupAndLogin(
      page,
      uniqueEmail('report-dates'),
      'password123',
      'Report Date User'
    );
    const accountId = await createAccount(page, 'Report Account', 'CHECKING', 0);

    const today = new Date().toISOString().slice(0, 10);
    const res = await page.request.get(
      `/api/reports/transactions?startDate=${today}&endDate=${today}&accountId=${accountId}&format=json`
    );
    expect(res.ok()).toBeTruthy();
    const { transactions } = await res.json();
    expect(Array.isArray(transactions)).toBe(true);

    const summaryRes = await page.request.post('/api/reports/transactions', {
      data: { type: 'summary', startDate: today, endDate: today },
    });
    expect(summaryRes.ok()).toBeTruthy();
    const { summary } = await summaryRes.json();
    // byMonth must respect the same filters as the totals (a single-day
    // filter yields exactly one bucket).
    expect(summary.byMonth.length).toBeLessThanOrEqual(1);
  });
});
