import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { endOfDay, startOfDay } from 'date-fns';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { isValidDateOrDateTime, parseDateOnly } from '@/lib/dates';

const dateOnlyOrIso = z
  .string()
  .refine(isValidDateOrDateTime, 'Expected a real YYYY-MM-DD date or ISO timestamp');

/** Treat an empty string as "no filter"; the page posts every field. */
const emptyToUndefined = (schema: z.ZodString) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), schema.optional());

const reportQuerySchema = z.object({
  startDate: emptyToUndefined(dateOnlyOrIso),
  endDate: emptyToUndefined(dateOnlyOrIso),
  accountId: emptyToUndefined(z.string().cuid()),
  categoryId: emptyToUndefined(z.string().cuid()),
  format: z.enum(['csv', 'json']).default('csv'),
});

const reportBodySchema = z.object({
  type: z.enum(['summary']),
  startDate: emptyToUndefined(dateOnlyOrIso),
  endDate: emptyToUndefined(dateOnlyOrIso),
  accountId: emptyToUndefined(z.string().cuid()),
  categoryId: emptyToUndefined(z.string().cuid()),
});

function rangeStart(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  // Date-only filters are calendar days in the server's local timezone. Using
  // new Date(value) here would start from UTC midnight and can shift the day.
  const localDate = parseDateOnly(value);
  return localDate ?? startOfDay(new Date(value));
}

function rangeEnd(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const localDate = parseDateOnly(value);
  return localDate ? endOfDay(localDate) : endOfDay(new Date(value));
}

/**
 * One where-builder shared by the totals, the group-bys and the monthly
 * buckets, so every part of the report respects the same filters.
 *
 * With `excludeAdjustments`, rows that exist to keep the ledger honest
 * rather than to report spending are left out: balance corrections, and
 * both legs of transfers between the user's own accounts.
 */
function buildReportWhere(options: {
  userId: string;
  accountId?: string;
  categoryId?: string;
  startDate?: string;
  endDate?: string;
  excludeAdjustments?: boolean;
}): Prisma.TransactionWhereInput {
  const where: Prisma.TransactionWhereInput = { userId: options.userId };
  if (options.excludeAdjustments) {
    where.isAdjustment = false;
    where.transferId = null;
    // Summaries describe settled cash flow, just like balances and budgets.
    // Raw exports still include pending rows and their status.
    where.pending = false;
  }
  if (options.accountId) where.accountId = options.accountId;
  if (options.categoryId) where.categoryId = options.categoryId;

  const gte = rangeStart(options.startDate);
  const lte = rangeEnd(options.endDate);
  if (gte || lte) {
    where.date = {};
    if (gte) where.date.gte = gte;
    if (lte) where.date.lte = lte;
  }

  return where;
}

/**
 * True when the request was aborted by the client (e.g. the user navigated
 * away mid-flight). Those are not server errors.
 */
function isAbortedRequest(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: string; name?: string; message?: string };
  return (
    err.code === 'ECONNRESET' ||
    err.name === 'AbortError' ||
    /aborted/i.test(err.message ?? '')
  );
}

function generateCSV(transactions: Array<Record<string, unknown>>): string {
  if (transactions.length === 0) return '';

  const headers = Object.keys(transactions[0]);
  const rows = transactions.map(row =>
    headers.map(h => {
      const val = row[h];
      if (val === null || val === undefined) return '';
      const str = String(val);
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    }).join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const parsed = reportQuerySchema.safeParse(Object.fromEntries(searchParams));

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid query', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { accountId, categoryId, format } = parsed.data;

    const where = buildReportWhere({
      userId: session.user.id,
      accountId,
      categoryId,
      startDate: parsed.data.startDate,
      endDate: parsed.data.endDate,
    });

    const transactions = await prisma.transaction.findMany({
      where,
      include: {
        account: { select: { name: true, type: true } },
        category: { select: { name: true, color: true, icon: true } },
      },
      orderBy: { date: 'desc' },
    });

    const exportData = transactions.map(t => ({
      id: t.id,
      date: t.date.toISOString().split('T')[0],
      merchant: t.merchant || '',
      amount: t.amount,
      type: t.amount >= 0 ? 'income' : 'expense',
      category: t.category?.name || 'Uncategorized',
      account: t.account.name,
      accountType: t.account.type,
      notes: t.notes || '',
      pending: t.pending,
      isRecurring: t.isRecurring,
      isAdjustment: t.isAdjustment,
      createdAt: t.createdAt.toISOString(),
    }));

    if (format === 'json') {
      return NextResponse.json({ transactions: exportData });
    }

    const csv = generateCSV(exportData);
    const filename = `transactions_${new Date().toISOString().split('T')[0]}.csv`;

    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    if (!isAbortedRequest(error)) {
      console.error('GET /api/reports/transactions error:', error);
    }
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
    const parsed = reportBodySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { accountId, categoryId, startDate, endDate } = parsed.data;

    const where = buildReportWhere({
      userId: session.user.id,
      accountId,
      categoryId,
      startDate,
      endDate,
      excludeAdjustments: true,
    });

    if (parsed.data.type === 'summary') {
      const [income, expenses, byCategory, byAccount, netWorth] = await Promise.all([
        prisma.transaction.aggregate({
          where: { ...where, amount: { gt: 0 } },
          _sum: { amount: true },
        }),
        prisma.transaction.aggregate({
          where: { ...where, amount: { lt: 0 } },
          _sum: { amount: true },
        }),
        prisma.transaction.groupBy({
          by: ['categoryId'],
          where: { ...where, amount: { lt: 0 } },
          _sum: { amount: true },
          _count: true,
          orderBy: { _sum: { amount: 'asc' } },
          take: 10,
        }),
        prisma.transaction.groupBy({
          by: ['accountId'],
          where,
          _sum: { amount: true },
          _count: true,
        }),
        prisma.account.aggregate({
          where: { userId: session.user.id },
          _sum: { balance: true },
        }),
      ]);

      // Monthly income/expense breakdown for the trend chart, using the same
      // filters as the headline totals.
      const monthlyTransactions = await prisma.transaction.findMany({
        where,
        select: { date: true, amount: true },
      });

      const monthlyTotals = new Map<
        string,
        { month: string; income: number; expense: number }
      >();
      for (const txn of monthlyTransactions) {
        const key = `${txn.date.getFullYear()}-${String(txn.date.getMonth() + 1).padStart(2, '0')}`;
        const entry = monthlyTotals.get(key) ?? {
          month: key,
          income: 0,
          expense: 0,
        };
        if (txn.amount >= 0) entry.income += txn.amount;
        else entry.expense += Math.abs(txn.amount);
        monthlyTotals.set(key, entry);
      }

      const byMonth = [...monthlyTotals.values()]
        .sort((a, b) => a.month.localeCompare(b.month))
        .map((m) => ({
          month: m.month,
          income: Math.round(m.income),
          expense: Math.round(m.expense),
        }));

      // groupBy can produce a null categoryId/accountId for unassigned
      // records; those cannot be used in an `in` filter.
      const categoryIds = byCategory
        .map(c => c.categoryId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0);
      const accountIds = byAccount
        .map(a => a.accountId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0);

      const categoryDetails = categoryIds.length > 0
        ? await prisma.category.findMany({
            where: { id: { in: categoryIds } },
            select: { id: true, name: true, color: true },
          })
        : [];

      const accountDetails = accountIds.length > 0
        ? await prisma.account.findMany({
            where: { id: { in: accountIds } },
            select: { id: true, name: true, type: true },
          })
        : [];

      return NextResponse.json({
        summary: {
          totalIncome: income._sum.amount || 0,
          totalExpenses: Math.abs(expenses._sum.amount || 0),
          netFlow: (income._sum.amount || 0) + (expenses._sum.amount || 0),
          netWorth: netWorth._sum.balance || 0,
          byCategory: byCategory.map(c => ({
            ...c,
            category: categoryDetails.find(cat => cat.id === c.categoryId),
            total: Math.abs(c._sum.amount || 0),
          })),
          byAccount: byAccount.map(a => ({
            ...a,
            account: accountDetails.find(acc => acc.id === a.accountId),
            total: a._sum.amount || 0,
          })),
          byMonth,
        },
      });
    }

    return NextResponse.json({ error: 'Invalid report type' }, { status: 400 });
  } catch (error) {
    // A client that navigates away aborts the request; that is not an error.
    if (!isAbortedRequest(error)) {
      console.error('POST /api/reports/transactions error:', error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
