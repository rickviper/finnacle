import { test, expect, Page } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import {
  createAccount,
  createCategory,
  createTransaction,
  signupAndLogin,
  uniqueEmail,
} from './helpers';

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_URL ?? 'file:./prisma/dev.db' } },
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

async function currentUserId(page: Page): Promise<string> {
  const session = await (await page.request.get('/api/auth/session')).json();
  return session.user.id;
}

test.describe('Foresight apply and contribution materialization', () => {
  test('applies plans atomically, refreshes the baseline, and is idempotent', async ({
    page,
  }) => {
    await signupAndLogin(page, uniqueEmail('foresight-apply'), 'password123', 'Foresight Apply');
    const userId = await currentUserId(page);
    const cashId = await createAccount(page, 'Apply Cash', 'CHECKING', 100);
    const savingsId = await createAccount(page, 'Apply Savings', 'SAVINGS', 0);
    const categoryId = await createCategory(page, 'Apply Category');
    const goalRes = await page.request.post('/api/goals', {
      data: { name: 'Apply Goal', targetAmount: 50, accountId: savingsId },
    });
    const goalId = (await goalRes.json()).goal.id;

    const created = await page.request.post('/api/foresight/scenarios', {
      data: {
        name: 'Apply All',
        horizonMonths: 2,
        overrides: [
          {
            id: 'new-rule',
            type: 'newRecurring',
            accountId: cashId,
            categoryId,
            merchant: 'APPLY RECURRING',
            amount: -10,
            frequency: 'MONTHLY',
            startMonthIndex: 0,
          },
          { id: 'budget', type: 'budgetOverride', categoryId, amount: 200 },
          {
            id: 'contribution',
            type: 'goalContribution',
            goalId,
            sourceAccountId: cashId,
            monthlyAmount: 25,
            startMonthIndex: 0,
          },
          { id: 'goal', type: 'goalOverride', goalId, targetAmount: 60 },
          {
            id: 'one-off',
            type: 'oneOff',
            accountId: cashId,
            merchant: 'Do not post yet',
            amount: -5,
            monthIndex: 0,
          },
        ],
      },
    });
    const scenario = (await created.json()).scenario;
    const applied = await page.request.post(
      `/api/foresight/scenarios/${scenario.id}/apply`
    );
    expect(applied.ok()).toBeTruthy();
    const body = await applied.json();
    expect(body.report.applied).toHaveLength(4);
    expect(body.report.skipped).toHaveLength(1);
    expect(body.scenario.overrides).toHaveLength(0);

    const rules = await prisma.categorizationRule.findMany({
      where: { userId, pattern: 'APPLY RECURRING' },
    });
    expect(rules).toHaveLength(1);
    expect(rules[0].amount).toBe(-10);
    const budget = await prisma.budget.findFirst({ where: { categoryId } });
    expect(budget?.amount).toBe(200);
    const contribution = await prisma.foresightContribution.findUnique({
      where: { userId_goalId: { userId: rules[0].userId, goalId } },
    });
    expect(contribution?.monthlyAmount).toBe(25);
    const goal = await prisma.goal.findUnique({ where: { id: goalId } });
    expect(goal?.targetAmount).toBe(60);

    // Re-adding the same override updates the mapped rule instead of duplicating it.
    await page.request.patch(`/api/foresight/scenarios/${scenario.id}`, {
      data: {
        overrides: [
          {
            id: 'new-rule',
            type: 'newRecurring',
            accountId: cashId,
            categoryId,
            merchant: 'APPLY RECURRING',
            amount: -10,
            frequency: 'MONTHLY',
            startMonthIndex: 0,
          },
        ],
      },
    });
    const reapplied = await page.request.post(
      `/api/foresight/scenarios/${scenario.id}/apply`
    );
    expect(reapplied.ok()).toBeTruthy();
    expect(await prisma.categorizationRule.count({ where: { userId, pattern: 'APPLY RECURRING' } })).toBe(1);

    const cash = await (await page.request.get(`/api/accounts/${cashId}`)).json();
    const savings = await (await page.request.get(`/api/accounts/${savingsId}`)).json();
    expect(cash.account.balance).toBe(100);
    expect(savings.account.balance).toBe(0);
  });

  test('materializes goal contributions as paired transfers exactly once', async ({
    page,
  }) => {
    await signupAndLogin(page, uniqueEmail('foresight-materialize'), 'password123', 'Foresight Materialize');
    const userId = await currentUserId(page);
    const cashId = await createAccount(page, 'Materialize Cash', 'CHECKING', 100);
    const savingsId = await createAccount(page, 'Materialize Savings', 'SAVINGS', 0);
    const goalRes = await page.request.post('/api/goals', {
      data: { name: 'Materialize Goal', targetAmount: 50, accountId: savingsId },
    });
    const goalId = (await goalRes.json()).goal.id;
    const scenarioRes = await page.request.post('/api/foresight/scenarios', {
      data: {
        name: 'Materialize Contribution',
        horizonMonths: 1,
        overrides: [
          {
            id: 'contribution',
            type: 'goalContribution',
            goalId,
            sourceAccountId: cashId,
            monthlyAmount: 25,
            startMonthIndex: 0,
          },
        ],
      },
    });
    const scenario = (await scenarioRes.json()).scenario;
    expect(
      (await page.request.post(`/api/foresight/scenarios/${scenario.id}/apply`)).ok()
    ).toBeTruthy();

    const contribution = await prisma.foresightContribution.findFirst({
      where: { goalId },
    });
    const past = new Date();
    past.setDate(past.getDate() - 3);
    await prisma.foresightContribution.update({
      where: { id: contribution!.id },
      data: { nextDate: past },
    });

    const responses = await Promise.all([
      page.request.get('/api/dashboard'),
      page.request.get('/api/dashboard'),
    ]);
    expect(responses.every((res) => res.ok())).toBe(true);
    const legs = await prisma.transaction.findMany({
      where: { userId, externalId: { startsWith: 'foresight-contribution:' } },
    });
    expect(legs).toHaveLength(2);
    expect(legs.map((leg) => leg.amount).sort((a, b) => a - b)).toEqual([-25, 25]);
    expect(legs[0].transferId).toBe(legs[1].transferId);

    const cash = await (await page.request.get(`/api/accounts/${cashId}`)).json();
    const savings = await (await page.request.get(`/api/accounts/${savingsId}`)).json();
    expect(cash.account.balance).toBe(75);
    expect(savings.account.balance).toBe(25);

    await page.request.get('/api/dashboard');
    expect(
      await prisma.transaction.count({
        where: { userId, externalId: { startsWith: 'foresight-contribution:' } },
      })
    ).toBe(2);
  });

  test('stale scenarios require rebase and never partially apply', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('foresight-stale-apply'), 'password123', 'Foresight Stale Apply');
    const userId = await currentUserId(page);
    const accountId = await createAccount(page, 'Stale Apply Cash', 'CHECKING', 100);
    const categoryId = await createCategory(page, 'Stale Apply Category');
    const scenarioRes = await page.request.post('/api/foresight/scenarios', {
      data: {
        name: 'Stale Apply',
        horizonMonths: 1,
        overrides: [
          {
            id: 'stale-rule',
            type: 'newRecurring',
            accountId,
            categoryId,
            merchant: 'STALE APPLY RULE',
            amount: -10,
            frequency: 'MONTHLY',
            startMonthIndex: 0,
          },
        ],
      },
    });
    const scenario = (await scenarioRes.json()).scenario;
    expect(await createTransaction(page, accountId, categoryId, 10, 'Change Baseline')).toBe(true);

    const stale = await page.request.post(`/api/foresight/scenarios/${scenario.id}/apply`);
    expect(stale.status()).toBe(409);
    expect((await stale.json()).requiresRebase).toBe(true);
    expect(await prisma.categorizationRule.count({ where: { userId, pattern: 'STALE APPLY RULE' } })).toBe(0);

    expect((await page.request.post(`/api/foresight/scenarios/${scenario.id}/rebase`)).ok()).toBeTruthy();
    const applied = await page.request.post(`/api/foresight/scenarios/${scenario.id}/apply`);
    expect(applied.ok()).toBeTruthy();
    expect(await prisma.categorizationRule.count({ where: { userId, pattern: 'STALE APPLY RULE' } })).toBe(1);
  });
});
