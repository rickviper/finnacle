import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { materializeDueRecurring } from '@/lib/recurring';
import { getPreferences } from '@/lib/preferences';

const MONTHS_SHOWN = 6;

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/** Label a month key ("2026-11") as "Nov". */
function monthLabel(key: string): string {
  const [, month] = key.split('-');
  return MONTH_NAMES[Number(month) - 1] ?? key;
}

/** Percent change from `previous` to `current`, rounded to one decimal. */
function percentChange(current: number, previous: number): number {
  if (previous === 0) return current === 0 ? 0 : 100;
  const raw = ((current - previous) / Math.abs(previous)) * 100;
  return Math.round(raw * 10) / 10;
}

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = session.user.id;

    // Post any recurring transactions that have come due.
    await materializeDueRecurring(userId);

    const [accounts, recentTransactions] = await Promise.all([
      prisma.account.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
        include: { _count: { select: { transactions: true } } },
      }),
      prisma.transaction.findMany({
        where: { userId },
        orderBy: { date: 'desc' },
        take: 5,
        include: {
          account: { select: { name: true, type: true } },
          category: { select: { name: true } },
        },
      }),
    ]);

    // The last MONTHS_SHOWN months, oldest first, including the current one.
    const now = new Date();
    const monthKeys: string[] = [];
    for (let i = MONTHS_SHOWN - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      monthKeys.push(
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      );
    }

    // The window starts at the beginning of the earliest month we chart.
    const [startYear, startMonth] = monthKeys[0].split('-').map(Number);
    const windowStart = new Date(startYear, startMonth - 1, 1);

    const transactions = await prisma.transaction.findMany({
      where: {
        userId,
        date: { gte: windowStart },
        pending: false,
      },
      select: { amount: true, date: true, accountId: true, isAdjustment: true, transferId: true },
    });

    // Bucket income/expense by month.
    const buckets = new Map<
      string,
      { income: number; expense: number }
    >();
    for (const key of monthKeys) {
      buckets.set(key, { income: 0, expense: 0 });
    }
    for (const txn of transactions) {
      // Adjustments keep balances aligned with the ledger; transfers merely
      // move money between the user's own accounts. Neither is income or
      // spending, so both stay out of the cash-flow buckets.
      if (txn.isAdjustment || txn.transferId) continue;
      const key = `${txn.date.getFullYear()}-${String(txn.date.getMonth() + 1).padStart(2, '0')}`;
      const bucket = buckets.get(key);
      if (!bucket) continue;
      if (txn.amount >= 0) {
        bucket.income += txn.amount;
      } else {
        bucket.expense += Math.abs(txn.amount);
      }
    }

    // Current net worth is the sum of account balances. Balances only ever
    // change through transactions, so the net worth at any past month end is
    // the current value minus everything that happened since.
    const currentNetWorth = accounts.reduce((sum, a) => sum + a.balance, 0);
    const creditAccounts = accounts.filter((a) => a.type === 'CREDIT');
    const currentDebt = creditAccounts.reduce(
      (sum, a) => sum + Math.abs(Math.min(0, a.balance)),
      0
    );

    const cashFlow: Array<{ month: string; income: number; expense: number }> = [];
    const netWorth: Array<{ month: string; netWorth: number }> = [];
    const incomeExpense: Array<{ month: string; income: number; expense: number }> = [];
    const debtTrend: number[] = [];

    for (const key of monthKeys) {
      const bucket = buckets.get(key)!;

      const month = monthLabel(key);
      cashFlow.push({
        month,
        income: Math.round(bucket.income),
        expense: Math.round(bucket.expense),
      });
      incomeExpense.push({
        month,
        income: Math.round(bucket.income),
        expense: Math.round(bucket.expense),
      });

      // Exclusive end of this month; everything after it happened later.
      const [y, m] = key.split('-').map(Number);
      const monthEnd = new Date(y, m, 1);

      const after = transactions
        .filter((t) => t.date >= monthEnd)
        .reduce((sum, t) => sum + t.amount, 0);
      netWorth.push({
        month,
        netWorth: Math.round(currentNetWorth - after),
      });

      // Debt a month ago: same idea, per credit account.
      const debtThen = creditAccounts.reduce((sum, account) => {
        const moved = transactions
          .filter((t) => t.accountId === account.id && t.date >= monthEnd)
          .reduce((acc, t) => acc + t.amount, 0);
        return sum + Math.abs(Math.min(0, account.balance - moved));
      }, 0);
      debtTrend.push(debtThen);
    }

    // Spending by category for the current month.
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const spendingByCategory = await prisma.transaction.groupBy({
      by: ['categoryId'],
      where: {
        userId,
        pending: false,
        amount: { lt: 0 },
        isAdjustment: false,
        transferId: null,
        date: { gte: monthStart, lt: nextMonth },
      },
      _sum: { amount: true },
      _count: true,
      orderBy: { _sum: { amount: 'asc' } },
      take: 10,
    });

    const categoryIds = spendingByCategory
      .map((c) => c.categoryId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);

    const categoryDetails = categoryIds.length
      ? await prisma.category.findMany({
          where: { id: { in: categoryIds } },
          select: { id: true, name: true, color: true },
        })
      : [];

    const byCategory = spendingByCategory.map((c) => {
      const detail = categoryDetails.find((cat) => cat.id === c.categoryId);
      return {
        category: detail?.name ?? 'Uncategorized',
        amount: Math.abs(c._sum.amount ?? 0),
        color: detail?.color ?? '#6b7280',
      };
    });

    // The next occurrences of every active recurring schedule, soonest
    // first. These are the user's upcoming bills and income.
    const upcomingRules = await prisma.categorizationRule.findMany({
      where: {
        userId,
        isRecurring: true,
        isActive: true,
        nextDate: { not: null },
        amount: { not: null },
        accountId: { not: null },
      },
      orderBy: { nextDate: 'asc' },
      take: 5,
      include: { account: { select: { name: true } } },
    });

    const upcomingBills = upcomingRules.map((rule) => ({
      id: rule.id,
      name: rule.pattern,
      amount: rule.amount ?? 0,
      frequency: rule.frequency ?? 'MONTHLY',
      nextDate: (rule.nextDate as Date).toISOString(),
      account: rule.account?.name ?? '',
    }));

    // This month's budgets with real usage, so the dashboard can show
    // progress and raise alerts without a second round trip. Spending is
    // computed from the month's posted transactions, the same way the
    // budgets API does it, rather than from the stored `spent` column.
    const monthBudgets = await prisma.budget.findMany({
      where: { userId, month: now.getMonth() + 1, year: now.getFullYear() },
      include: { category: { select: { name: true, color: true } } },
    });

    const budgetCategoryIds = monthBudgets.map((b) => b.categoryId);
    const budgetTransactions = budgetCategoryIds.length
      ? await prisma.transaction.findMany({
          where: {
            userId,
            categoryId: { in: budgetCategoryIds },
            date: { gte: monthStart, lt: nextMonth },
            amount: { lt: 0 },
            pending: false,
            isAdjustment: false,
            transferId: null,
          },
          select: { categoryId: true, amount: true },
        })
      : [];

    const spentByCategory = budgetTransactions.reduce((acc, t) => {
      acc[t.categoryId!] = (acc[t.categoryId!] || 0) + Math.abs(t.amount);
      return acc;
    }, {} as Record<string, number>);

    const budgetStatus = monthBudgets
      .map((b) => {
        const effective = b.amount + b.rolloverAmount;
        const spent = spentByCategory[b.categoryId] || 0;
        const percentUsed = effective > 0 ? Math.round((spent / effective) * 100) : 0;
        return {
          id: b.id,
          category: b.category.name,
          color: b.category.color,
          spent,
          amount: effective,
          percentUsed,
        };
      })
      .sort((a, b) => b.percentUsed - a.percentUsed);

    const budgetAlerts = budgetStatus
      .filter((b) => b.percentUsed >= 80)
      .slice(0, 3)
      .map((b) => ({
        category: b.category,
        percentUsed: b.percentUsed,
        level: b.percentUsed >= 100 ? ('over' as const) : ('nearing' as const),
      }));

    const { budgetAlerts: alertsEnabled } = await getPreferences(userId);

    // Stats with real month-over-month changes.
    const thisMonth = cashFlow[cashFlow.length - 1];
    const lastMonth = cashFlow[cashFlow.length - 2];
    const previousNetWorth = netWorth[netWorth.length - 2]?.netWorth ?? 0;
    const previousDebt = debtTrend[debtTrend.length - 2] ?? 0;

    const stats = [
      {
        name: 'Total Balance',
        value: currentNetWorth,
        change: percentChange(currentNetWorth, previousNetWorth),
      },
      {
        name: 'Income (This Month)',
        value: thisMonth?.income ?? 0,
        change: percentChange(thisMonth?.income ?? 0, lastMonth?.income ?? 0),
      },
      {
        name: 'Expenses (This Month)',
        value: thisMonth?.expense ?? 0,
        change: percentChange(thisMonth?.expense ?? 0, lastMonth?.expense ?? 0),
      },
      {
        name: 'Credit Card Debt',
        value: currentDebt,
        change: percentChange(currentDebt, previousDebt),
      },
    ];

    return NextResponse.json({
      stats,
      accounts: accounts.map((a) => ({
        id: a.id,
        name: a.name,
        type: a.type,
        balance: a.balance,
        currency: a.currency,
        _count: a._count,
      })),
      recentTransactions: recentTransactions.map((txn) => ({
        id: txn.id,
        date: txn.date.toISOString(),
        merchant: txn.merchant ?? 'Unnamed',
        amount: txn.amount,
        type: txn.amount >= 0 ? ('income' as const) : ('expense' as const),
        transfer: txn.transferId !== null,
        category: txn.category?.name ?? 'Uncategorized',
        account: txn.account.name,
        accountType: txn.account.type,
        pending: txn.pending,
        isRecurring: txn.isRecurring,
      })),
      upcomingBills,
      // The page limits only the visible rows. Totals need every budget.
      budgets: budgetStatus,
      budgetAlerts: alertsEnabled ? budgetAlerts : [],
      spendingByCategory: byCategory,
      cashFlow,
      netWorth,
      incomeExpense,
    });
  } catch (error) {
    console.error('GET /api/dashboard error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
