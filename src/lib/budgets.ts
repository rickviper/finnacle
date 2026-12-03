import { prisma } from '@/lib/prisma';

/**
 * Unused funds from the immediately preceding month's effective budget.
 * Carry is derived from one month only, so older rollover is preserved but
 * never counted twice.
 */
export async function calculateRolloverAmount(
  userId: string,
  categoryId: string,
  month: number,
  year: number
): Promise<number> {
  const previousMonth = month === 1 ? 12 : month - 1;
  const previousYear = month === 1 ? year - 1 : year;

  const previousBudget = await prisma.budget.findUnique({
    where: {
      userId_categoryId_month_year: {
        userId,
        categoryId,
        month: previousMonth,
        year: previousYear,
      },
    },
  });
  if (!previousBudget) return 0;

  const previousTransactions = await prisma.transaction.findMany({
    where: {
      userId,
      categoryId,
      date: {
        gte: new Date(previousYear, previousMonth - 1, 1),
        lt: new Date(previousYear, previousMonth, 1),
      },
      amount: { lt: 0 },
      pending: false,
      isAdjustment: false,
      transferId: null,
    },
    select: { amount: true },
  });
  const previousSpent = previousTransactions.reduce(
    (sum, transaction) => sum + Math.abs(transaction.amount),
    0
  );
  const previousEffective =
    previousBudget.amount +
    (previousBudget.rollover ? previousBudget.rolloverAmount : 0);

  return Math.max(0, previousEffective - previousSpent);
}
