import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { withUserWriteLock } from '@/lib/write-lock';

const budgetSchema = z.object({
  categoryId: z.string().cuid(),
  amount: z.number().positive(),
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
  rollover: z.boolean().default(false),
});

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const month = searchParams.get('month') ? parseInt(searchParams.get('month')!) : new Date().getMonth() + 1;
    const year = searchParams.get('year') ? parseInt(searchParams.get('year')!) : new Date().getFullYear();

    const budgets = await prisma.budget.findMany({
      where: { userId: session.user.id, month, year },
      include: {
        category: { select: { id: true, name: true, color: true, icon: true } },
      },
      orderBy: { category: { name: 'asc' } },
    });

    const categoryIds = budgets.map(b => b.categoryId);
    const transactions = categoryIds.length
      ? await prisma.transaction.findMany({
          where: {
            userId: session.user.id,
            categoryId: { in: categoryIds },
            date: {
              gte: new Date(year, month - 1, 1),
              lt: new Date(year, month, 1),
            },
            amount: { lt: 0 },
            pending: false,
          },
          select: { categoryId: true, amount: true },
        })
      : [];

    const spentByCategory = transactions.reduce((acc, t) => {
      acc[t.categoryId!] = (acc[t.categoryId!] || 0) + Math.abs(t.amount);
      return acc;
    }, {} as Record<string, number>);

    const budgetsWithSpent = budgets.map(budget => {
      // The effective budget is the base amount plus any carry-over.
      const totalAmount = budget.amount + budget.rolloverAmount;
      const spent = spentByCategory[budget.categoryId] || 0;
      return {
        ...budget,
        totalAmount,
        spent,
        remaining: totalAmount - spent,
        percentUsed: totalAmount > 0 ? (spent / totalAmount) * 100 : 0,
      };
    });

    return NextResponse.json({ budgets: budgetsWithSpent });
  } catch (error) {
    console.error('GET /api/budgets error:', error);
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
    const parsed = budgetSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors }, { status: 400 });
    }

    const { categoryId, amount, month, year, rollover } = parsed.data;

    return withUserWriteLock(session.user.id, async () => {
      // When rollover is enabled, carry the unused amount of the previous
      // month's budget into this one.
      const previousMonth = month === 1 ? 12 : month - 1;
      const previousYear = month === 1 ? year - 1 : year;

      const previousBudget = await prisma.budget.findUnique({
        where: {
          userId_categoryId_month_year: {
            userId: session.user.id,
            categoryId,
            month: previousMonth,
            year: previousYear,
          },
        },
      });

      let rolloverAmount = 0;
      if (rollover && previousBudget) {
        const previousTransactions = await prisma.transaction.findMany({
          where: {
            userId: session.user.id,
            categoryId,
            date: {
              gte: new Date(previousYear, previousMonth - 1, 1),
              lt: new Date(previousYear, previousMonth, 1),
            },
            amount: { lt: 0 },
            pending: false,
          },
          select: { amount: true },
        });

        const previousSpent = previousTransactions.reduce(
          (sum, t) => sum + Math.abs(t.amount),
          0
        );
        // The carry is computed from the previous month's *base* amount only,
        // never from amount + its own rollover , otherwise leftovers would
        // compound every month.
        const previousUnused = previousBudget.amount - previousSpent;
        rolloverAmount = previousUnused > 0 ? previousUnused : 0;
      }

      const category = await prisma.category.findFirst({
        where: { id: categoryId, userId: session.user.id },
      });
      if (!category) {
        return NextResponse.json({ error: 'Category not found' }, { status: 404 });
      }

      const existing = await prisma.budget.findUnique({
        where: { userId_categoryId_month_year: { userId: session.user.id, categoryId, month, year } },
      });

      if (existing) {
        return NextResponse.json({ error: 'Budget already exists for this category and month' }, { status: 400 });
      }

      const transactions = await prisma.transaction.findMany({
        where: {
          userId: session.user.id,
          categoryId,
          date: {
            gte: new Date(year, month - 1, 1),
            lt: new Date(year, month, 1),
          },
          amount: { lt: 0 },
          pending: false,
        },
        select: { amount: true },
      });

      const spent = transactions.reduce((sum, t) => sum + Math.abs(t.amount), 0);

      const budget = await prisma.budget.create({
        data: {
          userId: session.user.id,
          categoryId,
          // The base amount is stored as chosen; the carry is kept separately
          // so later rollover computations cannot compound it.
          amount,
          rolloverAmount,
          month,
          year,
          rollover,
          spent,
        },
        include: { category: { select: { id: true, name: true, color: true, icon: true } } },
      });

      return NextResponse.json({
        budget: {
          ...budget,
          totalAmount: budget.amount + budget.rolloverAmount,
        },
      }, { status: 201 });
    });
  } catch (error) {
    console.error('POST /api/budgets error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}