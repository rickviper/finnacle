import { test, expect, Page } from '@playwright/test';
import {
  createAccount,
  createRecurringRule,
  createTransaction,
  signupAndLogin,
  uniqueEmail,
} from './helpers';

function nextMonthIso(): string {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString();
}

async function createScenario(
  page: Page,
  name = 'Foresight Test',
  overrides: unknown[] = [],
  horizonMonths = 2
) {
  const response = await page.request.post('/api/foresight/scenarios', {
    data: { name, overrides, horizonMonths },
  });
  expect(response.ok()).toBeTruthy();
  return (await response.json()).scenario;
}

test.describe('Foresight scenario API', () => {
  test('CRUD and preview work without changing the real ledger', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('foresight-crud'), 'password123', 'Foresight CRUD');
    const accountId = await createAccount(page, 'Foresight Cash', 'CHECKING', 100);
    const categoryId = await (await page.request.post('/api/categories', {
      data: { name: 'Foresight Category', color: '#141414' },
    }).then((res) => res.json())).category.id;
    const ruleId = await createRecurringRule(
      page,
      'Foresight Rent',
      categoryId,
      accountId,
      -10,
      'MONTHLY',
      nextMonthIso()
    );

    const scenario = await createScenario(page);
    expect(scenario.snapshot.accounts[0].balance).toBe(100);
    expect(scenario.baseRevision).toBeTruthy();

    const preview = await page.request.post(
      `/api/foresight/scenarios/${scenario.id}/preview`
    );
    expect(preview.ok()).toBeTruthy();
    const projection = (await preview.json()).result;
    expect(projection.months).toHaveLength(2);
    expect(projection.months[0].closingNetWorth).toBe(90);
    expect(projection.months[1].closingNetWorth).toBe(80);

    const account = await (await page.request.get(`/api/accounts/${accountId}`)).json();
    expect(account.account.balance).toBe(100);
    const transactions = await (await page.request.get('/api/transactions')).json();
    expect(transactions.pagination.total).toBe(0);

    const patched = await page.request.patch(`/api/foresight/scenarios/${scenario.id}`, {
      data: { name: 'Renamed Foresight', horizonMonths: 1 },
    });
    expect(patched.ok()).toBeTruthy();
    expect((await patched.json()).scenario.name).toBe('Renamed Foresight');
    expect((await patched.json()).scenario.horizonMonths).toBe(1);

    const list = await (await page.request.get('/api/foresight/scenarios')).json();
    expect(list.scenarios).toHaveLength(1);
    expect(list.scenarios[0].name).toBe('Renamed Foresight');

    const deleted = await page.request.delete(`/api/foresight/scenarios/${scenario.id}`);
    expect(deleted.ok()).toBeTruthy();
    expect((await page.request.get(`/api/foresight/scenarios/${scenario.id}`)).status()).toBe(404);
    expect((await page.request.get(`/api/rules/${ruleId}`)).ok()).toBeTruthy();
  });

  test('scenario records and overrides are isolated per user', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('foresight-owner'), 'password123', 'Foresight Owner');
    const foreignAccountId = await createAccount(page, 'Foreign Account', 'CHECKING', 100);
    const scenario = await createScenario(page);

    await signupAndLogin(page, uniqueEmail('foresight-other'), 'password123', 'Foresight Other');
    for (const path of [
      `/api/foresight/scenarios/${scenario.id}`,
      `/api/foresight/scenarios/${scenario.id}/preview`,
      `/api/foresight/scenarios/${scenario.id}/rebase`,
    ]) {
      const response = path.endsWith('scenarios/' + scenario.id)
        ? await page.request.get(path)
        : await page.request.post(path);
      expect(response.status()).toBe(404);
    }

    const foreignOverride = await page.request.post('/api/foresight/scenarios', {
      data: {
        name: 'Invalid Foreign Override',
        horizonMonths: 1,
        overrides: [
          {
            id: 'foreign-account',
            type: 'oneOff',
            accountId: foreignAccountId,
            merchant: 'Foreign Account',
            amount: -1,
            monthIndex: 0,
          },
        ],
      },
    });
    expect(foreignOverride.status()).toBe(400);
  });

  test('rebase refreshes the snapshot and preserves overrides', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('foresight-rebase'), 'password123', 'Foresight Rebase');
    const accountId = await createAccount(page, 'Rebase Cash', 'CHECKING', 100);
    const scenario = await createScenario(page, 'Rebase Scenario', [
      {
        id: 'future-expense',
        type: 'oneOff',
        accountId,
        merchant: 'Future Expense',
        amount: -5,
        monthIndex: 0,
      },
    ]);

    expect(await createTransaction(page, accountId, null, 25, 'Rebase Income')).toBe(true);
    const rebased = await page.request.post(
      `/api/foresight/scenarios/${scenario.id}/rebase`
    );
    expect(rebased.ok()).toBeTruthy();
    const updated = (await rebased.json()).scenario;
    expect(updated.snapshot.accounts[0].balance).toBe(125);
    expect(updated.baseRevision).not.toBe(scenario.baseRevision);
    expect(updated.overrides).toHaveLength(1);

    const preview = await page.request.post(
      `/api/foresight/scenarios/${scenario.id}/preview`
    );
    expect((await preview.json()).result.months[0].closingNetWorth).toBe(120);
  });

  test('deleted references require review and invalid horizons are rejected', async ({
    page,
  }) => {
    await signupAndLogin(page, uniqueEmail('foresight-stale'), 'password123', 'Foresight Stale');
    const accountId = await createAccount(page, 'Stale Cash', 'CHECKING', 100);
    const categoryId = await (await page.request.post('/api/categories', {
      data: { name: 'Stale Category', color: '#141414' },
    }).then((res) => res.json())).category.id;
    const ruleId = await createRecurringRule(
      page,
      'Stale Rule',
      categoryId,
      accountId,
      -10,
      'MONTHLY',
      nextMonthIso()
    );
    const scenario = await createScenario(page, 'Stale Scenario', [
      { id: 'rule-change', type: 'recurringOverride', ruleId, isActive: false },
    ]);

    expect((await page.request.delete(`/api/rules/${ruleId}`)).ok()).toBeTruthy();
    const preview = await page.request.post(
      `/api/foresight/scenarios/${scenario.id}/preview`
    );
    expect(preview.status()).toBe(409);
    expect((await preview.json()).requiresReview).toBe(true);
    const rebase = await page.request.post(
      `/api/foresight/scenarios/${scenario.id}/rebase`
    );
    expect(rebase.status()).toBe(409);

    const invalid = await page.request.post('/api/foresight/scenarios', {
      data: { name: 'Invalid Horizon', horizonMonths: 37, overrides: [] },
    });
    expect(invalid.status()).toBe(400);
  });
});
