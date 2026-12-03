import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { withUserWriteLock } from '@/lib/write-lock';

const ruleUpdateSchema = z.object({
  pattern: z.string().min(1).optional(),
  matchType: z.enum(['CONTAINS', 'REGEX', 'EXACT']).optional(),
  field: z.enum(['MERCHANT', 'NOTES']).optional(),
  categoryId: z.string().cuid().optional(),
  priority: z.number().int().optional(),
  isActive: z.boolean().optional(),
  isRecurring: z.boolean().optional(),
  frequency: z.enum(['WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY']).nullish(),
  amount: z.number().nullish(),
  accountId: z.string().cuid().nullish(),
  nextDate: z.string().datetime().nullish(),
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
    const rule = await prisma.categorizationRule.findFirst({
      where: { id, userId: session.user.id },
      include: { category: { select: { id: true, name: true, color: true } } },
    });

    if (!rule) {
      return NextResponse.json({ error: 'Rule not found' }, { status: 404 });
    }

    return NextResponse.json({ rule });
  } catch (error) {
    console.error('GET /api/rules/[id] error:', error);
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
    const parsed = ruleUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    return withUserWriteLock(session.user.id, async () => {
      const rule = await prisma.categorizationRule.findFirst({
        where: { id, userId: session.user.id },
      });

      if (!rule) {
        return NextResponse.json({ error: 'Rule not found' }, { status: 404 });
      }

      if (parsed.data.categoryId) {
        const category = await prisma.category.findFirst({
          where: { id: parsed.data.categoryId, userId: session.user.id },
        });
        if (!category) {
          return NextResponse.json({ error: 'Category not found' }, { status: 404 });
        }
      }

      if (parsed.data.accountId) {
        const account = await prisma.account.findFirst({
          where: { id: parsed.data.accountId, userId: session.user.id },
        });
        if (!account) {
          return NextResponse.json({ error: 'Account not found' }, { status: 404 });
        }
      }

      const updated = await prisma.categorizationRule.update({
        where: { id },
        data: {
          ...parsed.data,
          // A rule that stops being recurring must not keep a schedule.
          ...(parsed.data.isRecurring === false
            ? { nextDate: null, amount: null, accountId: null, frequency: null }
            : {}),
        },
        include: {
          category: { select: { id: true, name: true, color: true } },
          account: { select: { id: true, name: true } },
        },
      });

      return NextResponse.json({ rule: updated });
    });
  } catch (error) {
    console.error('PUT /api/rules/[id] error:', error);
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
    const rule = await prisma.categorizationRule.findFirst({
      where: { id, userId: session.user.id },
    });

    if (!rule) {
      return NextResponse.json({ error: 'Rule not found' }, { status: 404 });
    }

    await prisma.categorizationRule.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/rules/[id] error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}