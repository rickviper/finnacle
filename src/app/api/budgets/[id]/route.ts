import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { withUserWriteLock } from '@/lib/write-lock';
import { calculateRolloverAmount } from '@/lib/budgets';

const budgetUpdateSchema = z.object({
  amount: z.number().positive().optional(),
  rollover: z.boolean().optional(),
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
    const budget = await prisma.budget.findFirst({
      where: { id, userId: session.user.id },
      include: { category: { select: { id: true, name: true, color: true, icon: true } } },
    });

    if (!budget) {
      return NextResponse.json({ error: 'Budget not found' }, { status: 404 });
    }

    const transactions = await prisma.transaction.findMany({
      where: {
        userId: session.user.id,
        categoryId: budget.categoryId,
        date: {
          gte: new Date(budget.year, budget.month - 1, 1),
          lt: new Date(budget.year, budget.month, 1),
        },
        amount: { lt: 0 },
        pending: false,
        isAdjustment: false,
        transferId: null,
      },
      select: { amount: true },
    });

    const spent = transactions.reduce((sum, t) => sum + Math.abs(t.amount), 0);
    const totalAmount = budget.amount + budget.rolloverAmount;

    return NextResponse.json({
      budget: {
        ...budget,
        totalAmount,
        spent,
        remaining: totalAmount - spent,
        percentUsed: totalAmount > 0 ? (spent / totalAmount) * 100 : 0,
      },
    });
  } catch (error) {
    console.error('GET /api/budgets/[id] error:', error);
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
    const parsed = budgetUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors }, { status: 400 });
    }

    return withUserWriteLock(session.user.id, async () => {
      const budget = await prisma.budget.findFirst({
        where: { id, userId: session.user.id },
      });

      if (!budget) {
        return NextResponse.json({ error: 'Budget not found' }, { status: 404 });
      }

      let rolloverAmount: number | undefined;
      if (parsed.data.rollover === false) {
        rolloverAmount = 0;
      } else if (parsed.data.rollover === true && !budget.rollover) {
        rolloverAmount = await calculateRolloverAmount(
          session.user.id,
          budget.categoryId,
          budget.month,
          budget.year
        );
      }

      const updated = await prisma.budget.update({
        where: { id },
        data: {
          ...parsed.data,
          ...(rolloverAmount === undefined ? {} : { rolloverAmount }),
        },
        include: { category: { select: { id: true, name: true, color: true, icon: true } } },
      });

      return NextResponse.json({ budget: updated });
    });
  } catch (error) {
    console.error('PUT /api/budgets/[id] error:', error);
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
    const budget = await prisma.budget.findFirst({
      where: { id, userId: session.user.id },
    });

    if (!budget) {
      return NextResponse.json({ error: 'Budget not found' }, { status: 404 });
    }

    await prisma.budget.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/budgets/[id] error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}