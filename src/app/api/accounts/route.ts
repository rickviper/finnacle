import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { SUPPORTED_CURRENCIES } from '@/lib/currencies';
import { ACCOUNT_PUBLIC_SELECT } from '@/lib/accounts';
import { getPreferences } from '@/lib/preferences';
import { withUserWriteLock } from '@/lib/write-lock';

/**
 * `currency` is accepted only so a client can say which currency it believes
 * the ledger uses. It must match the user's preference: accounts always hold
 * the ledger currency, otherwise dashboard totals would add unrelated
 * currencies together.
 */
const accountSchema = z.object({
  name: z.string().min(1).max(100),
  type: z.enum(['CHECKING', 'SAVINGS', 'CREDIT', 'INVESTMENT', 'LOAN', 'OTHER']),
  balance: z.number().default(0),
  currency: z.enum(SUPPORTED_CURRENCIES).optional(),
});

export async function GET(_request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const accounts = await prisma.account.findMany({
      where: { userId: session.user.id },
      select: {
        ...ACCOUNT_PUBLIC_SELECT,
        _count: { select: { transactions: true } },
      },
      orderBy: [{ type: 'asc' }, { name: 'asc' }],
    });

    return NextResponse.json({ accounts });
  } catch (error) {
    console.error('GET /api/accounts error:', error);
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
    const parsed = accountSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { name, type, balance, currency } = parsed.data;

    return withUserWriteLock(session.user.id, async () => {
      // The ledger has one currency. An account in any other currency would be
      // added to totals as if the numbers were comparable, so reject it and tell
      // the user where to change the currency instead.
      const { currency: ledgerCurrency } = await getPreferences(session.user.id);
      if (currency && currency !== ledgerCurrency) {
        return NextResponse.json(
          {
            error: `Accounts use your ledger currency (${ledgerCurrency}). Change the currency in Settings to use ${currency}.`,
          },
          { status: 400 }
        );
      }

      const existing = await prisma.account.findFirst({
        where: { userId: session.user.id, name },
      });
      if (existing) {
        return NextResponse.json({ error: 'Account with this name already exists' }, { status: 400 });
      }

      const account = await prisma.account.create({
        data: {
          userId: session.user.id,
          name,
          type,
          balance,
          currency: ledgerCurrency,
        },
        select: ACCOUNT_PUBLIC_SELECT,
      });

      return NextResponse.json({ account }, { status: 201 });
    });
  } catch (error) {
    console.error('POST /api/accounts error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
