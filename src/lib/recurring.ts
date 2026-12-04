import { prisma } from '@/lib/prisma';
import { withUserWriteLock } from '@/lib/write-lock';
import { advanceDate, Frequency } from '@/lib/foresight/schedule';

export { advanceDate } from '@/lib/foresight/schedule';
export type { Frequency } from '@/lib/foresight/schedule';

/**
 * Turn an average gap in days into a calendar frequency.
 */
export function frequencyForDays(days: number): Frequency {
  if (days <= 10) return 'WEEKLY';
  if (days <= 45) return 'MONTHLY';
  if (days <= 135) return 'QUARTERLY';
  return 'YEARLY';
}

/**
 * Create the transactions for every recurring schedule that is due.
 *
 * Idempotent: a schedule's `nextDate` is advanced past every occurrence it
 * creates, so calling this repeatedly never duplicates a transaction.
 */
export async function materializeDueRecurring(
  userId: string,
  today = new Date()
): Promise<number> {
  // Parallel dashboard requests must not both pass the same existence check
  // and post the same occurrence. The lock also covers the balance update.
  return withUserWriteLock(userId, () => materializeDueRecurringLocked(userId, today));
}

async function materializeDueRecurringLocked(
  userId: string,
  today: Date
): Promise<number> {
  const due = await prisma.categorizationRule.findMany({
    where: {
      userId,
      isRecurring: true,
      isActive: true,
      nextDate: { not: null, lte: today },
      amount: { not: null },
      // A schedule needs an account to post to.
      accountId: { not: null },
    },
  });

  let created = 0;

  for (const rule of due) {
    if (!rule.nextDate || rule.amount === null) continue;

    const amount = rule.amount;
    let occurrence = new Date(rule.nextDate);
    const frequency = (rule.frequency as Frequency) ?? 'MONTHLY';

    // Create every occurrence that is already due (a schedule that has not
    // been materialised for a while catches up).
    let guard = 0;
    while (occurrence <= today && guard < 120) {
      const externalId = `recurring:${rule.id}:${occurrence.toISOString().slice(0, 10)}`;

      const existing = await prisma.transaction.findFirst({
        where: { userId, externalId },
        select: { id: true },
      });

      if (!existing) {
        await prisma.$transaction(async (tx) => {
          await tx.transaction.create({
            data: {
              userId,
              accountId: rule.accountId!,
              amount,
              date: occurrence,
              merchant: rule.pattern,
              categoryId: rule.categoryId,
              isRecurring: true,
              recurringRuleId: rule.id,
              externalId,
              pending: false,
            },
          });

          if (rule.accountId) {
            await tx.account.update({
              where: { id: rule.accountId },
              data: { balance: { increment: amount } },
            });
          }
        });
        created++;
      }

      occurrence = advanceDate(occurrence, frequency);
      guard++;
    }

    await prisma.categorizationRule.update({
      where: { id: rule.id },
      data: { nextDate: occurrence },
    });
  }

  created += await materializeDueForesightContributions(userId, today);
  return created;
}

async function materializeDueForesightContributions(
  userId: string,
  today: Date
): Promise<number> {
  const due = await prisma.foresightContribution.findMany({
    where: { userId, isActive: true, nextDate: { lte: today } },
  });
  let created = 0;

  for (const contribution of due) {
    const [goal, source] = await Promise.all([
      prisma.goal.findFirst({
        where: { id: contribution.goalId, userId },
        select: { id: true, name: true, accountId: true },
      }),
      prisma.account.findFirst({
        where: { id: contribution.sourceAccountId, userId },
        select: { id: true, name: true },
      }),
    ]);
    if (!goal || !source || goal.accountId === source.id) continue;

    let occurrence = new Date(contribution.nextDate);
    let guard = 0;
    while (occurrence <= today && guard < 120) {
      const externalId = `foresight-contribution:${contribution.id}:${occurrence.toISOString().slice(0, 10)}`;
      const existing = await prisma.transaction.findFirst({
        where: { userId, externalId },
        select: { id: true },
      });

      if (!existing) {
        await prisma.$transaction(async (tx) => {
          const transferId = crypto.randomUUID();
          await tx.transaction.createMany({
            data: [
              {
                userId,
                accountId: source.id,
                amount: -contribution.monthlyAmount,
                date: occurrence,
                merchant: `Goal contribution to ${goal.name}`,
                isRecurring: true,
                transferId,
                transferAccountId: goal.accountId,
                externalId,
                pending: false,
              },
              {
                userId,
                accountId: goal.accountId,
                amount: contribution.monthlyAmount,
                date: occurrence,
                merchant: `Goal contribution from ${source.name}`,
                isRecurring: true,
                transferId,
                transferAccountId: source.id,
                externalId,
                pending: false,
              },
            ],
          });
          await tx.account.update({
            where: { id: source.id },
            data: { balance: { decrement: contribution.monthlyAmount } },
          });
          await tx.account.update({
            where: { id: goal.accountId },
            data: { balance: { increment: contribution.monthlyAmount } },
          });
        });
        created++;
      }

      occurrence = advanceDate(occurrence, 'MONTHLY');
      guard++;
    }

    await prisma.foresightContribution.update({
      where: { id: contribution.id },
      data: { nextDate: occurrence },
    });
  }

  return created;
}
