import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { withUserWriteLock } from '@/lib/write-lock';
import { isValidDateOrDateTime } from '@/lib/dates';

const transactionUpdateSchema = z.object({
  accountId: z.string().cuid().optional(),
  amount: z.number().optional(),
  date: z.string().datetime().refine(isValidDateOrDateTime, 'Invalid calendar date').optional(),
  merchant: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  categoryId: z.string().cuid().optional().nullable(),
  isRecurring: z.boolean().optional(),
  pending: z.boolean().optional(),
});

/**
 * The amount a transaction contributes to its account's balance.
 *
 * Balances only track posted (non-pending) transactions, and amounts are
 * stored signed (income >= 0, expenses < 0), so the contribution is either
 * the amount itself or nothing.
 */
function signedContribution(amount: number, pending: boolean): number {
  return pending ? 0 : amount;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const transaction = await prisma.transaction.findFirst({
      where: { id, userId: session.user.id },
      include: {
        account: { select: { id: true, name: true, type: true } },
        category: { select: { id: true, name: true, color: true, icon: true } },
      },
    });

    if (!transaction) {
      return NextResponse.json({ error: 'Transaction not found' }, { status: 404 });
    }

    return NextResponse.json({ transaction });
  } catch (error) {
    console.error('GET /api/transactions/[id] error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();
    const parsed = transactionUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors }, { status: 400 });
    }

    return withUserWriteLock(session.user.id, async () => {
      // Read the row only after acquiring the user's write lock. Otherwise two
      // concurrent edits can both calculate deltas from the same old amount.
      const transaction = await prisma.transaction.findFirst({
        where: { id, userId: session.user.id },
      });

      if (!transaction) {
        return NextResponse.json({ error: 'Transaction not found' }, { status: 404 });
      }

      // A transfer is a pair of linked rows; editing one leg alone would break
      // the pairing. Deleting and recreating the transfer is the supported path.
      if (transaction.transferId) {
        return NextResponse.json(
          { error: 'Transfers cannot be edited. Delete the transfer and create a new one.' },
          { status: 400 }
        );
      }

      if (parsed.data.accountId && parsed.data.accountId !== transaction.accountId) {
        const account = await prisma.account.findFirst({
          where: { id: parsed.data.accountId, userId: session.user.id },
        });
        if (!account) {
          return NextResponse.json({ error: 'Account not found' }, { status: 404 });
        }
      }

      if (parsed.data.categoryId) {
        const category = await prisma.category.findFirst({
          where: { id: parsed.data.categoryId, userId: session.user.id },
        });
        if (!category) {
          return NextResponse.json({ error: 'Category not found' }, { status: 404 });
        }
      }

      // The effective post-update state, filling in unchanged fields.
      const oldAccountId = transaction.accountId;
      const newAccountId = parsed.data.accountId ?? transaction.accountId;
      const oldContribution = signedContribution(transaction.amount, transaction.pending);
      const newContribution = signedContribution(
        parsed.data.amount ?? transaction.amount,
        parsed.data.pending ?? transaction.pending
      );

      const oldAccountDelta =
        oldAccountId === newAccountId
          ? newContribution - oldContribution
          : -oldContribution;
      const newAccountDelta = oldAccountId === newAccountId ? 0 : newContribution;

      const updated = await prisma.$transaction(async (tx) => {
        const updatedTx = await tx.transaction.update({
          where: { id },
          data: {
            ...parsed.data,
            date: parsed.data.date ? new Date(parsed.data.date) : undefined,
          },
          include: {
            account: { select: { id: true, name: true, type: true } },
            category: { select: { id: true, name: true, color: true, icon: true } },
          },
        });

        if (oldAccountDelta !== 0) {
          await tx.account.update({
            where: { id: oldAccountId },
            data: { balance: { increment: oldAccountDelta } },
          });
        }
        if (newAccountDelta !== 0) {
          await tx.account.update({
            where: { id: newAccountId },
            data: { balance: { increment: newAccountDelta } },
          });
        }

        return updatedTx;
      });

      return NextResponse.json({ transaction: updated });
    });
  } catch (error) {
    console.error('PUT /api/transactions/[id] error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    return withUserWriteLock(session.user.id, async () => {
      const transaction = await prisma.transaction.findFirst({
        where: { id, userId: session.user.id },
      });

      if (!transaction) {
        return NextResponse.json({ error: 'Transaction not found' }, { status: 404 });
      }

      // The ledger row(s) and the balance corrections are one atomic step.
      await prisma.$transaction(async (tx) => {
        if (transaction.transferId) {
          // Deleting one leg of a transfer removes the transfer: both rows go,
          // and both balances are restored.
          const legs = await tx.transaction.findMany({
            where: { userId: session.user.id, transferId: transaction.transferId },
          });

          for (const leg of legs) {
            const contribution = signedContribution(leg.amount, leg.pending);
            if (contribution !== 0) {
              await tx.account.update({
                where: { id: leg.accountId },
                data: { balance: { decrement: contribution } },
              });
            }
          }

          await tx.transaction.deleteMany({
            where: { userId: session.user.id, transferId: transaction.transferId },
          });
          return;
        }

        const contribution = signedContribution(transaction.amount, transaction.pending);
        if (contribution !== 0) {
          await tx.account.update({
            where: { id: transaction.accountId },
            data: { balance: { decrement: contribution } },
          });
        }

        await tx.transaction.delete({ where: { id } });
      });

      return NextResponse.json({ success: true });
    });
  } catch (error) {
    console.error('DELETE /api/transactions/[id] error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
