import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { withUserWriteLock } from '@/lib/write-lock';
import { isValidDateOrDateTime } from '@/lib/dates';

const transferSchema = z.object({
  fromAccountId: z.string().cuid(),
  toAccountId: z.string().cuid(),
  amount: z.number().positive('Amount must be greater than zero'),
  date: z.string().datetime().refine(isValidDateOrDateTime, 'Invalid calendar date'),
  notes: z.string().optional().nullable(),
});

/**
 * Move money between two of the user's own accounts.
 *
 * A transfer is stored as two ledger rows that share a `transferId`: the
 * outgoing leg (negative) on the source account and the incoming leg
 * (positive) on the destination account. Balances move with the rows in one
 * atomic step, the same way single transactions do. Transfers carry no
 * category and are excluded from income/expense reporting.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = transferSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors }, { status: 400 });
    }

    const { fromAccountId, toAccountId, amount, date, notes } = parsed.data;

    if (fromAccountId === toAccountId) {
      return NextResponse.json(
        { error: 'Invalid input', details: { toAccountId: ['Choose two different accounts'] } },
        { status: 400 }
      );
    }

    return withUserWriteLock(session.user.id, async () => {
      const accounts = await prisma.account.findMany({
        where: { id: { in: [fromAccountId, toAccountId] }, userId: session.user.id },
      });

      const from = accounts.find((a) => a.id === fromAccountId);
      const to = accounts.find((a) => a.id === toAccountId);

      if (!from || !to) {
        return NextResponse.json({ error: 'Account not found' }, { status: 404 });
      }

      const transferId = crypto.randomUUID();
      const occurredAt = new Date(date);

      // Both ledger rows and both balance updates are one atomic step: a
      // failure partway through would leave an account out of sync with its
      // ledger.
      await prisma.$transaction(async (tx) => {
        await tx.transaction.createMany({
          data: [
            {
              userId: session.user.id,
              accountId: fromAccountId,
              amount: -amount,
              date: occurredAt,
              merchant: `Transfer to ${to.name}`,
              notes: notes ?? null,
              transferId,
              transferAccountId: toAccountId,
            },
            {
              userId: session.user.id,
              accountId: toAccountId,
              amount,
              date: occurredAt,
              merchant: `Transfer from ${from.name}`,
              notes: notes ?? null,
              transferId,
              transferAccountId: fromAccountId,
            },
          ],
        });

        await tx.account.update({
          where: { id: fromAccountId },
          data: { balance: { decrement: amount } },
        });
        await tx.account.update({
          where: { id: toAccountId },
          data: { balance: { increment: amount } },
        });
      });

      return NextResponse.json({ transferId }, { status: 201 });
    });
  } catch (error) {
    console.error('POST /api/transfers error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
