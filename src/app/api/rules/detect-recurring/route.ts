import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { advanceDate, frequencyForDays } from '@/lib/recurring';
import { withUserWriteLock } from '@/lib/write-lock';

interface RecurringCandidate {
  merchant: string;
  categoryId: string | null;
  categoryName: string | null;
  amount: number;
  count: number;
  avgDaysBetween: number;
  lastDate: Date;
  confidence: number;
  /** The account the occurrences were posted to. */
  accountId: string | null;
}

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const minOccurrences = parseInt(searchParams.get('minOccurrences') || '3');
    // Include quarterly schedules as the page advertises; callers can still
    // request a narrower window explicitly.
    const maxDaysBetween = parseInt(searchParams.get('maxDaysBetween') || '100');
    const lookbackMonths = parseInt(searchParams.get('lookbackMonths') || '6');

    const sinceDate = new Date();
    sinceDate.setMonth(sinceDate.getMonth() - lookbackMonths);

    const transactions = await prisma.transaction.findMany({
      where: {
        userId: session.user.id,
        date: { gte: sinceDate },
        isRecurring: false,
        pending: false,
        merchant: { not: null },
      },
      select: {
        id: true,
        merchant: true,
        amount: true,
        date: true,
        categoryId: true,
        accountId: true,
        category: { select: { name: true } },
      },
      orderBy: { date: 'asc' },
    });

    const byMerchant = new Map<string, typeof transactions>();
    for (const txn of transactions) {
      const key = `${txn.merchant}|${txn.amount}`;
      if (!byMerchant.has(key)) byMerchant.set(key, []);
      byMerchant.get(key)!.push(txn);
    }

    const candidates: RecurringCandidate[] = [];

    for (const [key, txns] of byMerchant) {
      if (txns.length < minOccurrences) continue;

      const sorted = txns.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      const intervals: number[] = [];

      for (let i = 1; i < sorted.length; i++) {
        const prev = new Date(sorted[i - 1].date).getTime();
        const curr = new Date(sorted[i].date).getTime();
        const days = (curr - prev) / (1000 * 60 * 60 * 24);
        intervals.push(days);
      }

      const avgDaysBetween = intervals.reduce((a, b) => a + b, 0) / intervals.length;
      const stdDev = Math.sqrt(
        intervals.reduce((sum, d) => sum + Math.pow(d - avgDaysBetween, 2), 0) / intervals.length
      );

      if (avgDaysBetween > maxDaysBetween) continue;
      if (stdDev > 7) continue;

      const confidence = Math.min(100, Math.round(
        (txns.length / 6) * 30 +
        (1 - Math.min(stdDev, 7) / 7) * 40 +
        (avgDaysBetween >= 27 && avgDaysBetween <= 31 ? 30 : 0)
      ));

      const [merchant, amountStr] = key.split('|');
      const mostRecent = sorted[sorted.length - 1];
      candidates.push({
        merchant: merchant!,
        categoryId: mostRecent.categoryId,
        categoryName: mostRecent.category?.name || null,
        amount: parseFloat(amountStr),
        count: txns.length,
        avgDaysBetween: Math.round(avgDaysBetween),
        lastDate: new Date(mostRecent.date),
        confidence,
        accountId: mostRecent.accountId,
      });
    }

    candidates.sort((a, b) => b.confidence - a.confidence);

    return NextResponse.json({ candidates });
  } catch (error) {
    console.error('GET /api/rules/detect-recurring error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

const candidateSchema = z.object({
  merchant: z.string().min(1).max(200),
  // The rule model requires a category, so a candidate without one is
  // rejected up front with a clear error rather than a Prisma failure.
  categoryId: z.string().cuid(),
  pattern: z.string().max(200).optional(),
  matchType: z.enum(['CONTAINS', 'EXACT', 'REGEX']).optional(),
  field: z.enum(['MERCHANT', 'NOTES']).optional(),
  amount: z.number().optional(),
  avgDaysBetween: z.number().optional(),
  lastDate: z.string().optional(),
  accountId: z.string().cuid().nullable().optional(),
});

const createRuleSchema = z.object({
  candidateId: candidateSchema,
  createRule: z.boolean(),
  markTransactions: z.boolean().optional(),
  makeRecurring: z.boolean().optional(),
  accountId: z.string().cuid().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = createRuleSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const {
      candidateId: candidate,
      createRule,
      markTransactions,
      makeRecurring,
      accountId,
    } = parsed.data;

    if (createRule) {
      return withUserWriteLock(session.user.id, async () => {
        const {
          merchant,
          categoryId,
          pattern,
          matchType,
          field,
          amount,
          avgDaysBetween,
          lastDate,
          accountId: candidateAccountId,
        } = candidate;

        // A confirmed recurring schedule needs an account to post to and a
        // cadence to follow.
        const targetAccount = accountId || candidateAccountId || null;
        const frequency = makeRecurring
          ? frequencyForDays(Number(avgDaysBetween) || 30)
          : null;
        const start = lastDate ? new Date(lastDate) : new Date();
        const nextDate = makeRecurring ? advanceDate(start, frequency!) : null;

        // Referenced records must belong to the caller: a rule pointing at
        // another user's category or account would corrupt their books.
        if (categoryId) {
          const category = await prisma.category.findFirst({
            where: { id: categoryId, userId: session.user.id },
            select: { id: true },
          });
          if (!category) {
            return NextResponse.json({ error: 'Category not found' }, { status: 404 });
          }
        }

        if (targetAccount) {
          const account = await prisma.account.findFirst({
            where: { id: targetAccount, userId: session.user.id },
            select: { id: true },
          });
          if (!account) {
            return NextResponse.json({ error: 'Account not found' }, { status: 404 });
          }
        }

        const rule = await prisma.categorizationRule.create({
          data: {
            userId: session.user.id,
            pattern: pattern || merchant,
            matchType: matchType || 'CONTAINS',
            field: field || 'MERCHANT',
            categoryId,
            priority: 10,
            isActive: true,
            isRecurring: Boolean(makeRecurring),
            frequency,
            // Keep the sign: a negative amount is an expense.
            amount: makeRecurring ? Number(amount) || 0 : null,
            accountId: makeRecurring ? targetAccount : null,
            startDate: makeRecurring ? start : null,
            nextDate,
          },
        });

        if (markTransactions) {
          await prisma.transaction.updateMany({
            where: {
              userId: session.user.id,
              merchant,
              // Only the occurrences that produced this candidate belong to
              // the schedule, not every amount and account with this merchant.
              amount,
              accountId: candidateAccountId ?? undefined,
              isRecurring: false,
            },
            data: { isRecurring: true, recurringRuleId: rule.id },
          });
        }

        return NextResponse.json({ rule, success: true });
      });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    console.error('POST /api/rules/detect-recurring error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}