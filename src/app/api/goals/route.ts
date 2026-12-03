import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { listGoals, presentGoal } from '@/lib/goals';
import { goalSchema } from '@/lib/goal-schema';
import { withUserWriteLock } from '@/lib/write-lock';

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    return NextResponse.json({ goals: await listGoals(session.user.id) });
  } catch (error) {
    console.error('GET /api/goals error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = goalSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { name, targetAmount, accountId, targetDate, notes } = parsed.data;

    return withUserWriteLock(session.user.id, async () => {
      // Fetching through the userId guard makes another user's account
      // indistinguishable from a missing one.
      const account = await prisma.account.findFirst({
        where: { id: accountId, userId: session.user.id },
      });
      if (!account) {
        return NextResponse.json({ error: 'Account not found' }, { status: 400 });
      }

      const goal = await prisma.goal.create({
        data: {
          userId: session.user.id,
          accountId,
          name,
          targetAmount,
          targetDate: targetDate ? new Date(`${targetDate}T00:00:00`) : null,
          notes: notes?.trim() ? notes.trim() : null,
        },
        include: {
          account: { select: { id: true, name: true, balance: true, currency: true } },
        },
      });

      return NextResponse.json({ goal: presentGoal(goal) }, { status: 201 });
    });
  } catch (error) {
    console.error('POST /api/goals error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
