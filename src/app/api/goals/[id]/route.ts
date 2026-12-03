import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { presentGoal } from '@/lib/goals';
import { goalSchema } from '@/lib/goal-schema';
import { withUserWriteLock } from '@/lib/write-lock';

const goalUpdateSchema = goalSchema.partial();

async function findGoal(userId: string, id: string) {
  return prisma.goal.findFirst({
    where: { id, userId },
    include: {
      account: { select: { id: true, name: true, balance: true, currency: true } },
    },
  });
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
    return withUserWriteLock(session.user.id, async () => {
      const existing = await findGoal(session.user.id, id);
      if (!existing) {
        return NextResponse.json({ error: 'Goal not found' }, { status: 404 });
      }

      const parsed = goalUpdateSchema.safeParse(await request.json());
      if (!parsed.success) {
        return NextResponse.json(
          { error: 'Invalid input', details: parsed.error.flatten().fieldErrors },
          { status: 400 }
        );
      }

      const { name, targetAmount, accountId, targetDate, notes } = parsed.data;

      if (accountId && accountId !== existing.accountId) {
        const account = await prisma.account.findFirst({
          where: { id: accountId, userId: session.user.id },
        });
        if (!account) {
          return NextResponse.json({ error: 'Account not found' }, { status: 400 });
        }
      }

      const goal = await prisma.goal.update({
        where: { id },
        data: {
          name,
          targetAmount,
          accountId,
          targetDate:
            targetDate === undefined
              ? undefined
              : targetDate
                ? new Date(`${targetDate}T00:00:00`)
                : null,
          notes:
            notes === undefined
              ? undefined
              : notes === null || !notes.trim()
                ? null
                : notes.trim(),
        },
        include: {
          account: { select: { id: true, name: true, balance: true, currency: true } },
        },
      });

      return NextResponse.json({ goal: presentGoal(goal) });
    });
  } catch (error) {
    console.error('PUT /api/goals/[id] error:', error);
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
    const existing = await prisma.goal.findFirst({
      where: { id, userId: session.user.id },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Goal not found' }, { status: 404 });
    }

    await prisma.goal.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/goals/[id] error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
