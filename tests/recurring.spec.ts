import { test, expect } from '@playwright/test';
import {
  createAccount,
  createCategory,
  createRecurringRule,
  createTransaction,
  signupAndLogin,
  uniqueEmail,
} from './helpers';

const API = '/api';

/** The 1st of a month, `offset` months away from now. */
function firstOfMonth(offset: number): string {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + offset, 1).toISOString();
}

/** Transactions carrying a recurring external id are the generated ones. */
function isGenerated(txn: { externalId: string | null }): boolean {
  return typeof txn.externalId === 'string' && txn.externalId.startsWith('recurring:');
}

test.describe('Recurring transactions', () => {
  test('a confirmed schedule posts the due occurrence', async ({ page }) => {
    await signupAndLogin(
      page,
      uniqueEmail('playwright-recurring'),
      'password123',
      'Recurring User'
    );

    const accountId = await createAccount(page, 'Rent Account', 'CHECKING', 0);
    const categoryId = await createCategory(page, 'Rent Category', '#ef4444');
    expect(accountId).toBeTruthy();
    expect(categoryId).toBeTruthy();

    // Three months of rent, one per month, ending a month ago. The detector
    // needs a consistent gap of roughly a month.
    for (const offset of [-3, -2, -1]) {
      await createTransaction(
        page,
        accountId,
        categoryId,
        -1200,
        'CITY RENT',
        firstOfMonth(offset)
      );
    }

    // The detector should find it
    const detectRes = await page.request.get(`${API}/rules/detect-recurring`);
    const detectData = await detectRes.json();
    const candidate = detectData.candidates.find(
      (c: { merchant: string }) => c.merchant === 'CITY RENT'
    );
    expect(candidate).toBeTruthy();
    expect(candidate.amount).toBe(-1200);
    expect(candidate.accountId).toBe(accountId);

    // Confirm it as a recurring schedule
    const createRes = await page.request.post(`${API}/rules/detect-recurring`, {
      data: {
        candidateId: {
          merchant: candidate.merchant,
          categoryId: candidate.categoryId,
          pattern: candidate.merchant,
          matchType: 'CONTAINS',
          field: 'MERCHANT',
          amount: candidate.amount,
          avgDaysBetween: candidate.avgDaysBetween,
          lastDate: candidate.lastDate,
          accountId: candidate.accountId,
        },
        createRule: true,
        markTransactions: true,
        makeRecurring: true,
      },
    });
    expect(createRes.ok()).toBeTruthy();

    const rule = (await createRes.json()).rule;
    expect(rule.isRecurring).toBe(true);
    expect(rule.frequency).toBe('MONTHLY');
    expect(rule.amount).toBe(-1200);
    expect(rule.accountId).toBe(accountId);
    expect(rule.nextDate).toBeTruthy();

    // Nothing extra exists yet
    const beforeRes = await page.request.get(`${API}/transactions?search=CITY RENT`);
    const beforeData = await beforeRes.json();
    expect(beforeData.transactions).toHaveLength(3);
    expect(beforeData.transactions.filter(isGenerated)).toHaveLength(0);

    // Loading the dashboard materialises the due occurrence
    const dashRes = await page.request.get(`${API}/dashboard`);
    expect(dashRes.ok()).toBeTruthy();

    const afterRes = await page.request.get(`${API}/transactions?search=CITY RENT`);
    const afterData = await afterRes.json();
    expect(afterData.transactions).toHaveLength(4);

    const generated = afterData.transactions.filter(isGenerated);
    expect(generated).toHaveLength(1);
    expect(generated[0].amount).toBe(-1200);
    expect(generated[0].isRecurring).toBe(true);
    expect(generated[0].recurringRuleId).toBe(rule.id);
    expect(generated[0].accountId).toBe(accountId);
    expect(generated[0].categoryId).toBe(categoryId);

    // The account balance moved with it: 3 original + 1 generated
    const accountsRes = await page.request.get(`${API}/accounts`);
    const accountsData = await accountsRes.json();
    const account = accountsData.accounts.find(
      (a: { id: string }) => a.id === accountId
    );
    expect(account.balance).toBe(-4800);
  });

  test('a schedule with an explicit past date posts on the dashboard', async ({ page }) => {
    await signupAndLogin(
      page,
      uniqueEmail('playwright-recurring-explicit'),
      'password123',
      'Recurring Explicit User'
    );

    const accountId = await createAccount(page, 'Explicit Account', 'CHECKING', 0);
    const categoryId = await createCategory(page, 'Explicit Category', '#8b5cf6');

    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() - 3);

    const ruleId = await createRecurringRule(
      page,
      'EXPLICIT SUBSCRIPTION',
      categoryId,
      accountId,
      -19.99,
      'MONTHLY',
      dueDate.toISOString()
    );
    expect(ruleId).toBeTruthy();

    await page.request.get(`${API}/dashboard`);

    const res = await page.request.get(`${API}/transactions?search=EXPLICIT`);
    const data = await res.json();
    expect(data.transactions).toHaveLength(1);
    expect(data.transactions[0].isRecurring).toBe(true);
    expect(data.transactions[0].amount).toBe(-19.99);
    expect(data.transactions[0].recurringRuleId).toBe(ruleId);
    expect(data.transactions[0].externalId).toBe(
      `recurring:${ruleId}:${dueDate.toISOString().slice(0, 10)}`
    );
  });

  test('materialising repeatedly does not duplicate transactions', async ({ page }) => {
    await signupAndLogin(
      page,
      uniqueEmail('playwright-recurring-idem'),
      'password123',
      'Recurring Idempotent User'
    );

    const accountId = await createAccount(page, 'Idem Account', 'CHECKING', 0);
    const categoryId = await createCategory(page, 'Idem Category', '#22c55e');

    for (const offset of [-3, -2, -1]) {
      await createTransaction(
        page,
        accountId,
        categoryId,
        -50,
        'MONTHLY COFFEE',
        firstOfMonth(offset)
      );
    }

    const detectRes = await page.request.get(`${API}/rules/detect-recurring`);
    const candidate = (await detectRes.json()).candidates.find(
      (c: { merchant: string }) => c.merchant === 'MONTHLY COFFEE'
    );
    expect(candidate).toBeTruthy();

    await page.request.post(`${API}/rules/detect-recurring`, {
      data: {
        candidateId: {
          merchant: candidate.merchant,
          categoryId: candidate.categoryId,
          pattern: candidate.merchant,
          matchType: 'CONTAINS',
          field: 'MERCHANT',
          amount: candidate.amount,
          avgDaysBetween: candidate.avgDaysBetween,
          lastDate: candidate.lastDate,
          accountId: candidate.accountId,
        },
        createRule: true,
        markTransactions: true,
        makeRecurring: true,
      },
    });

    // Hit the dashboard several times
    for (let i = 0; i < 3; i++) {
      const res = await page.request.get(`${API}/dashboard`);
      expect(res.ok()).toBeTruthy();
    }

    const res = await page.request.get(`${API}/transactions?search=MONTHLY COFFEE`);
    const data = await res.json();
    // 3 original + exactly 1 generated
    expect(data.transactions).toHaveLength(4);
    expect(data.transactions.filter(isGenerated)).toHaveLength(1);
  });

  test('a schedule can be removed from the recurring page', async ({ page }) => {
    await signupAndLogin(
      page,
      uniqueEmail('playwright-recurring-delete'),
      'password123',
      'Recurring Delete User'
    );

    const accountId = await createAccount(page, 'Delete Account', 'CHECKING', 0);
    const categoryId = await createCategory(page, 'Delete Category', '#ef4444');

    for (const offset of [-3, -2, -1]) {
      await createTransaction(
        page,
        accountId,
        categoryId,
        -25,
        'GYM MEMBERSHIP',
        firstOfMonth(offset)
      );
    }

    const detectRes = await page.request.get(`${API}/rules/detect-recurring`);
    const candidate = (await detectRes.json()).candidates.find(
      (c: { merchant: string }) => c.merchant === 'GYM MEMBERSHIP'
    );
    expect(candidate).toBeTruthy();

    const createRes = await page.request.post(`${API}/rules/detect-recurring`, {
      data: {
        candidateId: {
          merchant: candidate.merchant,
          categoryId: candidate.categoryId,
          pattern: candidate.merchant,
          matchType: 'CONTAINS',
          field: 'MERCHANT',
          amount: candidate.amount,
          avgDaysBetween: candidate.avgDaysBetween,
          lastDate: candidate.lastDate,
          accountId: candidate.accountId,
        },
        createRule: true,
        markTransactions: true,
        makeRecurring: true,
      },
    });
    const rule = (await createRes.json()).rule;

    // The recurring page lists the schedule
    await page.goto('/dashboard/recurring');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('[data-testid="recurring-schedules"]')).toBeVisible({
      timeout: 15000,
    });
    await expect(
      page.locator(`[data-testid="recurring-schedule-${rule.id}"]`)
    ).toBeVisible({ timeout: 10000 });

    // Remove it
    page.once('dialog', (d) => d.accept());
    await page.click(`[data-testid="delete-schedule-${rule.id}"]`);
    await page.waitForTimeout(1500);

    const rulesRes = await page.request.get(`${API}/rules`);
    const rulesData = await rulesRes.json();
    expect(
      rulesData.rules.filter((r: { isRecurring: boolean }) => r.isRecurring)
    ).toHaveLength(0);
  });
});
