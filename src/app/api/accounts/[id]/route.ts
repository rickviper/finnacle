import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { ACCOUNT_PUBLIC_SELECT } from '@/lib/accounts';
import { withUserWriteLock } from '@/lib/write-lock';

/**
 * `currency` is not editable here. Changing it would silently reinterpret
 * every stored amount, so currency changes go through the appearance API,
 * which converts the whole ledger.
 */
const accountUpdateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  type: z.enum(['CHECKING', 'SAVINGS', 'CREDIT', 'INVESTMENT', 'LOAN', 'OTHER']).optional(),
  balance: z.number().optional(),
});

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
    const account = await prisma.account.findFirst({
      where: { id, userId: session.user.id },
      select: {
        ...ACCOUNT_PUBLIC_SELECT,
        _count: { select: { transactions: true } },
      },
    });

    if (!account) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }

    return NextResponse.json({ account });
  } catch (error) {
    console.error('GET /api/accounts/[id] error:', error);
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
    const parsed = accountUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    return withUserWriteLock(session.user.id, async () => {
      const account = await prisma.account.findFirst({
        where: { id, userId: session.user.id },
      });

      if (!account) {
        return NextResponse.json({ error: 'Account not found' }, { status: 404 });
      }

      if (parsed.data.name && parsed.data.name !== account.name) {
        const existing = await prisma.account.findFirst({
          where: { userId: session.user.id, name: parsed.data.name, NOT: { id } },
        });
        if (existing) {
          return NextResponse.json({ error: 'Account with this name already exists' }, { status: 400 });
        }
      }

      const oldBalance = account.balance;

      // A manual balance change is recorded as an adjustment transaction so the
      // invariant "balance === sum of signed transactions" keeps holding. Both
      // writes happen atomically: a failure must not leave them out of sync.
      const updated = await prisma.$transaction(async (tx) => {
        const updatedAccount = await tx.account.update({
          where: { id },
          data: {
            name: parsed.data.name,
            type: parsed.data.type,
            balance: parsed.data.balance,
          },
          select: ACCOUNT_PUBLIC_SELECT,
        });

        if (parsed.data.balance !== undefined && parsed.data.balance !== oldBalance) {
          const diff = parsed.data.balance - oldBalance;
          await tx.transaction.create({
            data: {
              userId: session.user.id,
              accountId: id,
              amount: diff,
              date: new Date(),
              merchant: 'Balance Adjustment',
              categoryId: null,
              notes: 'Manual balance correction',
              pending: false,
              isAdjustment: true,
            },
          });
        }

        return updatedAccount;
      });

      return NextResponse.json({ account: updated });
    });
  } catch (error) {
    console.error('PUT /api/accounts/[id] error:', error);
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
    const account = await prisma.account.findFirst({
      where: { id, userId: session.user.id },
      include: { _count: { select: { transactions: true } } },
    });

    if (!account) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }

    if (account._count.transactions > 0) {
      return NextResponse.json(
        { error: 'Cannot delete account with transactions. Delete transactions first.' },
        { status: 409 }
      );
    }

    await prisma.account.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/accounts/[id] error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
