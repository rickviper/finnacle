import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { withUserWriteLock } from '@/lib/write-lock';
import { isValidDateOrDateTime } from '@/lib/dates';
import { applyCategorizationRules } from '@/lib/categorization';

const transactionSchema = z.object({
  accountId: z.string().cuid(),
  amount: z.number(),
  date: z.string().datetime().refine(isValidDateOrDateTime, 'Invalid calendar date'),
  merchant: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  categoryId: z.string().cuid().optional().nullable(),
  isRecurring: z.boolean().default(false),
  pending: z.boolean().default(false),
});

const querySchema = z.object({
  page: z.coerce.number().positive().default(1),
  limit: z.coerce.number().positive().max(100).default(25),
  accountId: z.string().cuid().optional(),
  categoryId: z.string().cuid().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  search: z.string().optional(),
  type: z.enum(['income', 'expense', 'transfer', 'all']).default('all'),
  sortField: z.enum(['date', 'amount', 'merchant']).default('date'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    let parsed;
    try {
      parsed = querySchema.safeParse(Object.fromEntries(searchParams));
    } catch (e) {
      console.error('Query parsing error:', e);
      return NextResponse.json({ error: 'Invalid query', details: 'Failed to parse query parameters' }, { status: 400 });
    }

    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid query', details: parsed.error.flatten().fieldErrors }, { status: 400 });
    }

    const { page, limit, accountId, categoryId, startDate, endDate, search, type, sortField, sortOrder } = parsed.data;
    const skip = (page - 1) * limit;

    const where: Prisma.TransactionWhereInput = {
      userId: session.user.id,
    };

    if (accountId) where.accountId = accountId;
    if (categoryId) where.categoryId = categoryId;
    if (startDate || endDate) {
      where.date = {};
      if (startDate) where.date.gte = new Date(startDate);
      if (endDate) where.date.lte = new Date(endDate);
    }
    if (search && search.trim()) {
      const searchTerm = search.trim();
      // SQLite's LIKE is case-insensitive for ASCII characters by default
      where.OR = [
        { merchant: { contains: searchTerm } },
        { notes: { contains: searchTerm } },
      ];
    }
    // Transfers are neither income nor spending, so the income and expense
    // filters skip both of their legs; they have a filter of their own.
    if (type === 'income') {
      where.amount = { gt: 0 };
      where.transferId = null;
    }
    if (type === 'expense') {
      where.amount = { lt: 0 };
      where.transferId = null;
    }
    if (type === 'transfer') where.transferId = { not: null };

    const [transactions, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        include: {
          account: { select: { id: true, name: true, type: true } },
          category: { select: { id: true, name: true, color: true, icon: true } },
        },
        // An `id` tiebreaker keeps pagination stable when rows share the
        // sort value (e.g. several transactions on the same day).
        orderBy: [{ [sortField]: sortOrder }, { id: 'asc' }],
        skip,
        take: limit,
      }),
      prisma.transaction.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return NextResponse.json({
      transactions,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1,
      },
    });
  } catch (error) {
    console.error('GET /api/transactions error:', error);
    console.error('Error stack:', error instanceof Error ? error.stack : 'No stack');
    return NextResponse.json({ error: 'Internal server error', details: error instanceof Error ? error.message : 'Unknown error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = transactionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors }, { status: 400 });
    }

    const { accountId, amount, date, merchant, notes, categoryId, isRecurring, pending } = parsed.data;

    return withUserWriteLock(session.user.id, async () => {
      const account = await prisma.account.findFirst({
        where: { id: accountId, userId: session.user.id },
      });

      if (!account) {
        return NextResponse.json({ error: 'Account not found' }, { status: 404 });
      }

      if (categoryId) {
        const category = await prisma.category.findFirst({
          where: { id: categoryId, userId: session.user.id },
        });
        if (!category) {
          return NextResponse.json({ error: 'Category not found' }, { status: 404 });
        }
      }

      // Rules fill an uncategorized row, but never override an explicit user
      // selection. CSV imports use the same matcher and priority ordering.
      let effectiveCategoryId = categoryId ?? null;
      if (!effectiveCategoryId) {
        const [categorized] = await applyCategorizationRules(session.user.id, [
          { merchant, notes },
        ]);
        effectiveCategoryId = categorized.categoryId;
      }

      // The ledger row and the balance update are one atomic step: a failure
      // between them would leave the account out of sync with its ledger.
      const transaction = await prisma.$transaction(async (tx) => {
        const created = await tx.transaction.create({
          data: {
            userId: session.user.id,
            accountId,
            amount,
            date: new Date(date),
            merchant,
            notes,
            categoryId: effectiveCategoryId,
            isRecurring,
            pending,
          },
          include: {
            account: { select: { id: true, name: true, type: true } },
            category: { select: { id: true, name: true, color: true, icon: true } },
          },
        });

        if (!pending) {
          await tx.account.update({
            where: { id: accountId },
            data: { balance: { increment: amount } },
          });
        }

        return created;
      });

      return NextResponse.json({ transaction }, { status: 201 });
    });
  } catch (error) {
    console.error('POST /api/transactions error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}