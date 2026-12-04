import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { snapshotRevision } from './revision';
import type { ForesightSnapshot } from './types';
import type { Frequency } from './schedule';

function cents(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Capture only the state needed to project a user's future ledger. */
export async function buildForesightSnapshot(
  userId: string,
  now = new Date(),
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<ForesightSnapshot> {
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();
  const baselineStart = new Date(currentYear, now.getMonth() - 3, 1);
  const baselineEnd = new Date(currentYear, now.getMonth(), 1);

  const [accounts, recurring, goals, contributions, categories, budgets, baselineTransactions] = await Promise.all([
    db.account.findMany({
      where: { userId },
      select: { id: true, name: true, type: true, balance: true, currency: true },
      orderBy: { createdAt: 'asc' },
    }),
    db.categorizationRule.findMany({
      where: {
        userId,
        isRecurring: true,
        isActive: true,
        nextDate: { not: null },
        amount: { not: null },
        accountId: { not: null },
      },
      select: {
        id: true,
        accountId: true,
        categoryId: true,
        pattern: true,
        amount: true,
        frequency: true,
        nextDate: true,
      },
      orderBy: { nextDate: 'asc' },
    }),
    db.goal.findMany({
      where: { userId },
      select: {
        id: true,
        accountId: true,
        name: true,
        targetAmount: true,
        targetDate: true,
      },
      orderBy: { createdAt: 'asc' },
    }),
    db.foresightContribution.findMany({
      where: { userId, isActive: true },
      select: {
        id: true,
        goalId: true,
        sourceAccountId: true,
        monthlyAmount: true,
        nextDate: true,
      },
      orderBy: { nextDate: 'asc' },
    }),
    db.category.findMany({
      where: { userId },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    db.budget.findMany({
      where: { userId, month: currentMonth, year: currentYear },
      select: {
        categoryId: true,
        amount: true,
        rolloverAmount: true,
        spent: true,
        month: true,
        year: true,
        rollover: true,
      },
    }),
    db.transaction.findMany({
      where: {
        userId,
        date: { gte: baselineStart, lt: baselineEnd },
        pending: false,
        isAdjustment: false,
        transferId: null,
      },
      select: { amount: true },
    }),
  ]);

  const baselineIncome = baselineTransactions
    .filter((transaction) => transaction.amount > 0)
    .reduce((sum, transaction) => sum + transaction.amount, 0) / 3;
  const baselineExpense = baselineTransactions
    .filter((transaction) => transaction.amount < 0)
    .reduce((sum, transaction) => sum + Math.abs(transaction.amount), 0) / 3;

  const snapshot: ForesightSnapshot = {
    baseAt: now.toISOString(),
    baseRevision: '',
    currency: accounts[0]?.currency ?? 'INR',
    categories,
    accounts,
    recurring: recurring.map((rule) => ({
      id: rule.id,
      accountId: rule.accountId!,
      categoryId: rule.categoryId,
      merchant: rule.pattern,
      amount: rule.amount!,
      frequency: (rule.frequency ?? 'MONTHLY') as Frequency,
      nextDate: rule.nextDate!.toISOString(),
    })),
    goals: goals.map((goal) => ({
      ...goal,
      targetDate: goal.targetDate?.toISOString() ?? null,
    })),
    contributions: contributions.map((contribution) => ({
      ...contribution,
      nextDate: contribution.nextDate.toISOString(),
    })),
    budgets,
    baseline: {
      income: cents(baselineIncome),
      expense: cents(baselineExpense),
    },
  };
  snapshot.baseRevision = snapshotRevision(snapshot);
  return snapshot;
}
