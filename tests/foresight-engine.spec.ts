import { test, expect } from '@playwright/test';
import { projectForesight } from '../src/lib/foresight/engine';
import { snapshotRevision } from '../src/lib/foresight/revision';
import type { ForesightSnapshot } from '../src/lib/foresight/types';

function fixture(): ForesightSnapshot {
  return {
    baseAt: '2026-01-15T12:00:00.000Z',
    baseRevision: 'fixture',
    currency: 'INR',
    categories: [],
    accounts: [
      { id: 'cash', name: 'Cash', type: 'CHECKING', balance: 100, currency: 'INR' },
      { id: 'savings', name: 'Savings', type: 'SAVINGS', balance: 0, currency: 'INR' },
    ],
    recurring: [],
    goals: [],
    contributions: [],
    budgets: [],
    baseline: { income: 0, expense: 0 },
  };
}

test.describe('Foresight projection engine', () => {
  test('posts recurring expenses in future months without touching the snapshot', () => {
    const snapshot = fixture();
    snapshot.recurring.push({
      id: 'rent',
      accountId: 'cash',
      categoryId: 'housing',
      merchant: 'Rent',
      amount: -10,
      frequency: 'MONTHLY',
      nextDate: '2026-01-31T00:00:00.000Z',
    });

    const result = projectForesight(snapshot, [], { horizonMonths: 2 });
    expect(result.months.map((month) => month.key)).toEqual(['2026-02', '2026-03']);
    expect(result.months[0].closingNetWorth).toBe(90);
    expect(result.months[1].closingNetWorth).toBe(80);
    expect(snapshot.accounts[0].balance).toBe(100);
    expect(snapshot.recurring[0].nextDate).toBe('2026-01-31T00:00:00.000Z');
  });

  test('goal contributions move money without creating net worth', () => {
    const snapshot = fixture();
    snapshot.goals.push({
      id: 'emergency',
      accountId: 'savings',
      name: 'Emergency Fund',
      targetAmount: 50,
      targetDate: null,
    });

    const result = projectForesight(snapshot, [
      {
        id: 'monthly-save',
        type: 'goalContribution',
        goalId: 'emergency',
        sourceAccountId: 'cash',
        monthlyAmount: 25,
        startMonthIndex: 0,
      },
    ], { horizonMonths: 2 });

    expect(result.months[0].accountBalances.cash).toBe(75);
    expect(result.months[0].accountBalances.savings).toBe(25);
    expect(result.months[0].closingNetWorth).toBe(100);
    expect(result.months[0].goalContributions).toBe(25);
    expect(result.goalOutcomes.emergency.achievedMonth).toBe('2026-03');
  });

  test('one-off spending identifies the first shortfall', () => {
    const snapshot = fixture();
    snapshot.accounts[0].balance = 20;
    const result = projectForesight(snapshot, [
      {
        id: 'large-purchase',
        type: 'oneOff',
        accountId: 'cash',
        merchant: 'Large Purchase',
        amount: -30,
        monthIndex: 0,
      },
    ]);

    expect(result.firstShortfall).toEqual({
      month: '2026-02',
      accountId: 'cash',
      accountName: 'Cash',
      amount: 10,
    });
  });

  test('rollover carries remaining effective funds without compounding', () => {
    const snapshot = fixture();
    snapshot.budgets.push({
      categoryId: 'food',
      amount: 100,
      rolloverAmount: 50,
      spent: 0,
      month: 1,
      year: 2026,
      rollover: true,
    });
    snapshot.recurring.push({
      id: 'food-spend',
      accountId: 'cash',
      categoryId: 'food',
      merchant: 'Food Spend',
      amount: -25,
      frequency: 'MONTHLY',
      nextDate: '2026-01-31T00:00:00.000Z',
    });

    const result = projectForesight(snapshot, [], { horizonMonths: 2 });
    expect(result.months[0].budgets.food).toMatchObject({
      effective: 250,
      spent: 25,
      remaining: 225,
    });
    expect(result.months[1].budgets.food).toMatchObject({
      effective: 325,
      spent: 25,
      remaining: 300,
    });
  });

  test('recurring overrides and new schedules respect their start month', () => {
    const snapshot = fixture();
    snapshot.recurring.push({
      id: 'old-rule',
      accountId: 'cash',
      categoryId: null,
      merchant: 'Old Rule',
      amount: -20,
      frequency: 'MONTHLY',
      nextDate: '2026-02-01T00:00:00.000Z',
    });

    const result = projectForesight(snapshot, [
      { id: 'pause', type: 'recurringOverride', ruleId: 'old-rule', isActive: false },
      {
        id: 'new-rule',
        type: 'newRecurring',
        accountId: 'cash',
        merchant: 'New Rule',
        amount: -15,
        frequency: 'MONTHLY',
        startMonthIndex: 1,
      },
    ], { horizonMonths: 2 });

    expect(result.months[0].expenses).toBe(0);
    expect(result.months[0].closingNetWorth).toBe(100);
    expect(result.months[1].expenses).toBe(15);
    expect(result.months[1].closingNetWorth).toBe(85);
  });

  test('baseline variable cash flow affects net worth, not account balances', () => {
    const snapshot = fixture();
    snapshot.baseline = { income: 100, expense: 40 };
    const result = projectForesight(snapshot, []);
    expect(result.months[0].accountBalances.cash).toBe(100);
    expect(result.months[0].closingNetWorth).toBe(160);
    expect(result.months[0].income).toBe(100);
    expect(result.months[0].expenses).toBe(40);
  });

  test('safe daily spending accounts for remaining current-month commitments', () => {
    const snapshot = fixture();
    snapshot.recurring.push({
      id: 'current-bill',
      accountId: 'cash',
      categoryId: null,
      merchant: 'Current Bill',
      amount: -20,
      frequency: 'MONTHLY',
      nextDate: '2026-01-20T00:00:00.000Z',
    });
    const result = projectForesight(snapshot, []);
    expect(result.safeDailySpend).toBe(5);
  });

  test('explains net-worth changes and goal completion differences', () => {
    const snapshot = fixture();
    snapshot.categories.push({ id: 'food', name: 'Food' });
    snapshot.goals.push({
      id: 'emergency',
      accountId: 'savings',
      name: 'Emergency Fund',
      targetAmount: 50,
      targetDate: null,
    });
    const result = projectForesight(snapshot, [
      {
        id: 'save',
        type: 'goalContribution',
        goalId: 'emergency',
        sourceAccountId: 'cash',
        monthlyAmount: 25,
        startMonthIndex: 0,
      },
      { id: 'food-budget', type: 'budgetOverride', categoryId: 'food', amount: 200 },
      {
        id: 'purchase',
        type: 'oneOff',
        accountId: 'cash',
        merchant: 'Large Purchase',
        amount: -25,
        monthIndex: 0,
      },
    ], { horizonMonths: 2 });

    expect(result.explanations.summary[0]).toContain('₹25.00 less');
    expect(result.explanations.summary.join(' ')).toContain(
      'Emergency Fund is reached in 2026-03; the current path does not reach it in this horizon.'
    );
    expect(result.explanations.assumptions.join(' ')).toContain('Large Purchase');
    expect(result.explanations.assumptions.join(' ')).toContain('Food: monthly budget set to ₹200.00');
    expect(result.explanations.warnings).toHaveLength(1);
  });

  test('handles a 36-month scenario with 200 overrides', () => {
    const snapshot = fixture();
    const overrides = Array.from({ length: 200 }, (_, index) => ({
      id: `override-${index}`,
      type: 'oneOff' as const,
      accountId: 'cash',
      merchant: `Override ${index}`,
      amount: index % 2 === 0 ? 1 : -1,
      monthIndex: index % 36,
    }));
    const started = Date.now();
    const result = projectForesight(snapshot, overrides, { horizonMonths: 36 });
    expect(result.months).toHaveLength(36);
    expect(Date.now() - started).toBeLessThan(3000);
  });

  test('snapshot revision is deterministic and ignores timestamps', () => {
    const first = fixture();
    const second = structuredClone(first);
    second.baseAt = '2027-01-01T00:00:00.000Z';
    second.baseRevision = 'other';
    expect(snapshotRevision(first)).toBe(snapshotRevision(second));
    second.accounts[0].balance = 101;
    expect(snapshotRevision(first)).not.toBe(snapshotRevision(second));
  });
});
