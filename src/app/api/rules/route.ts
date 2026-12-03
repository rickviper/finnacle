import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { advanceDate } from '@/lib/recurring';
import { withUserWriteLock } from '@/lib/write-lock';

const ruleSchema = z.object({
  pattern: z.string().min(1),
  matchType: z.enum(['CONTAINS', 'REGEX', 'EXACT']),
  field: z.enum(['MERCHANT', 'NOTES']),
  categoryId: z.string().cuid(),
  priority: z.number().int().default(0),
  isActive: z.boolean().default(true),
  isRecurring: z.boolean().default(false),
  frequency: z.enum(['WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY']).nullish(),
  amount: z.number().nullish(),
  accountId: z.string().cuid().nullish(),
  startDate: z.string().datetime().nullish(),
  /** The first occurrence. Defaults to one interval from the start date. */
  nextDate: z.string().datetime().nullish(),
});

export async function GET(_request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const rules = await prisma.categorizationRule.findMany({
      where: { userId: session.user.id },
      include: {
        category: { select: { id: true, name: true, color: true } },
        account: { select: { id: true, name: true } },
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
    });

    return NextResponse.json({ rules });
  } catch (error) {
    console.error('GET /api/rules error:', error);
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
    const parsed = ruleSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const {
      pattern,
      matchType,
      field,
      categoryId,
      priority,
      isActive,
      isRecurring,
      frequency,
      amount,
      accountId,
      startDate,
      nextDate,
    } = parsed.data;

    return withUserWriteLock(session.user.id, async () => {
      const category = await prisma.category.findFirst({
        where: { id: categoryId, userId: session.user.id },
      });
      if (!category) {
        return NextResponse.json({ error: 'Category not found' }, { status: 404 });
      }

      if (accountId) {
        const account = await prisma.account.findFirst({
          where: { id: accountId, userId: session.user.id },
        });
        if (!account) {
          return NextResponse.json({ error: 'Account not found' }, { status: 404 });
        }
      }

      const start = startDate ? new Date(startDate) : new Date();

      const rule = await prisma.categorizationRule.create({
        data: {
          userId: session.user.id,
          pattern,
          matchType,
          field,
          categoryId,
          priority,
          isActive,
          isRecurring,
          frequency: isRecurring ? frequency ?? 'MONTHLY' : null,
          amount: isRecurring ? amount ?? null : null,
          accountId: isRecurring ? accountId ?? null : null,
          startDate: isRecurring ? start : null,
          nextDate: isRecurring
            ? nextDate
              ? new Date(nextDate)
              : advanceDate(start, frequency ?? 'MONTHLY')
            : null,
        },
        include: {
          category: { select: { id: true, name: true, color: true } },
          account: { select: { id: true, name: true } },
        },
      });

      return NextResponse.json({ rule }, { status: 201 });
    });
  } catch (error) {
    console.error('POST /api/rules error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}