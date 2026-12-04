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

  return created;
}
