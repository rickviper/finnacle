import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const accounts = await prisma.account.findMany({
      where: { userId: session.user.id },
      select: {
        id: true,
        name: true,
        type: true,
        _count: { select: { transactions: true } },
      },
    });

    const recentSyncs = await prisma.transaction.groupBy({
      by: ['accountId'],
      where: { userId: session.user.id },
      _max: { createdAt: true },
      _count: true,
      orderBy: { _max: { createdAt: 'desc' } },
      take: 10,
    });

    // Import history, newest first
    const imports = await prisma.syncImport.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: 'desc' },
      take: 25,
      include: { account: { select: { name: true } } },
    });

    return NextResponse.json({
      accounts: accounts.map(acc => {
        const sync = recentSyncs.find(s => s.accountId === acc.id);
        return {
          ...acc,
          transactionCount: acc._count.transactions,
          lastImport: sync?._max.createdAt,
        };
      }),
      history: imports.map((entry) => ({
        id: entry.id,
        date: entry.createdAt.toISOString(),
        account: entry.account?.name ?? 'Unknown account',
        imported: entry.imported,
        duplicates: entry.duplicates,
        status: entry.status,
      })),
    });
  } catch (error) {
    console.error('GET /api/sync/status error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}