'use client';

import { useState, useEffect, useCallback } from 'react';
import { useCurrency } from '@/components/currency-provider';
import { format } from 'date-fns';
import { AlertTriangle } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { isSupportedCurrency } from '@/lib/currencies';
import {
  SpendingByCategoryChart,
  CashFlowChart,
  NetWorthChart,
  IncomeExpenseBarChart,
} from '@/components/charts';
import { useToast } from '@/hooks/use-toast';

interface StatValue {
  name: string;
  value: number;
  change: number;
}

interface Transaction {
  id: string;
  date: string;
  merchant: string;
  amount: number;
  type: 'income' | 'expense';
  transfer: boolean;
  category: string;
  account: string;
  accountType: string;
  pending: boolean;
  isRecurring: boolean;
}

interface UpcomingBill {
  id: string;
  name: string;
  amount: number;
  frequency: string;
  nextDate: string;
  account: string;
}

interface BudgetStatus {
  id: string;
  category: string;
  color: string;
  spent: number;
  amount: number;
  percentUsed: number;
}

interface BudgetAlert {
  category: string;
  percentUsed: number;
  level: 'over' | 'nearing';
}

interface Account {
  id: string;
  name: string;
  type: string;
  balance: number;
  currency: string;
  _count: { transactions: number };
}

interface SpendingByCategory {
  category: string;
  amount: number;
  color: string;
}

interface CashFlowData {
  month: string;
  income: number;
  expense: number;
}

interface NetWorthData {
  month: string;
  netWorth: number;
}

interface DashboardData {
  stats: StatValue[];
  recentTransactions: Transaction[];
  accounts: Account[];
  spendingByCategory: SpendingByCategory[];
  cashFlowData: CashFlowData[];
  netWorthData: NetWorthData[];
  incomeExpenseData: CashFlowData[];
  upcomingBills: UpcomingBill[];
  budgets: BudgetStatus[];
  budgetAlerts: BudgetAlert[];
}

/**
 * Whether a rising value is good news for this stat.
 *
 * Growing expenses or credit-card debt is bad, even though the generic
 * "positive = green" mapping would paint it as a win.
 */
function isIncreaseGood(statName: string): boolean {
  return statName !== 'Expenses (This Month)' && statName !== 'Credit Card Debt';
}

/** Compact money for the budget ring, where the full figure does not fit. */
function formatCompactMoney(value: number, code: string): string {
  const currency = isSupportedCurrency(code) ? code : 'INR';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(value);
  } catch {
    return value.toFixed(2);
  }
}

/** Human label for when a recurring occurrence next lands. */
function billDueLabel(nextDate: string): string {
  const due = new Date(nextDate);
  const today = new Date();

  // Compare whole calendar days so the time of day never skews the count.
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate()).getTime();
  const todayDay = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const days = Math.round((dueDay - todayDay) / 86400000);

  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  if (days > 1) return `Due in ${days} days`;
  if (days === -1) return '1 day overdue';
  return `${Math.abs(days)} days overdue`;
}

/** Fill colour for a budget bar from where the budget stands. */
function budgetTone(percentUsed: number): string {
  if (percentUsed >= 100) return 'bg-negative';
  if (percentUsed >= 80) return 'bg-warning';
  return 'bg-foreground';
}

export default function DashboardPage() {
  const { formatCurrency, currency } = useCurrency();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();

  const fetchDashboardData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/dashboard');
      if (!res.ok) {
        throw new Error('Failed to fetch dashboard data');
      }

      const payload = await res.json();

      setData({
        stats: payload.stats as StatValue[],
        recentTransactions: payload.recentTransactions as Transaction[],
        accounts: payload.accounts as Account[],
        spendingByCategory: payload.spendingByCategory as SpendingByCategory[],
        cashFlowData: payload.cashFlow as CashFlowData[],
        netWorthData: payload.netWorth as NetWorthData[],
        incomeExpenseData: payload.incomeExpense as CashFlowData[],
        upcomingBills: payload.upcomingBills as UpcomingBill[],
        budgets: payload.budgets as BudgetStatus[],
        budgetAlerts: payload.budgetAlerts as BudgetAlert[],
      });
    } catch (err) {
      console.error('Failed to fetch dashboard data:', err);
      setError('Failed to load dashboard data');
      toast({ title: 'Error', description: 'Failed to load dashboard data', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const changeCaption = (stat: StatValue | undefined) => {
    if (!stat || stat.change === 0) return null;
    const good = (stat.change > 0) === isIncreaseGood(stat.name);
    return (
      <p className={cn('mt-1 text-xs font-medium', good ? 'text-positive' : 'text-negative')}>
        {stat.change >= 0 ? '+' : ''}
        {stat.change}% vs last month
      </p>
    );
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">Dashboard</h1>
        </div>
        <div className="grid gap-6 lg:grid-cols-[306px_minmax(0,1fr)] lg:items-start">
          <div className="h-80 rounded-lg bg-muted order-2 lg:order-1" />
          <div className="space-y-6 order-1 lg:order-2">
            <div className="h-44 rounded-lg bg-muted" />
            <div className="h-56 rounded-lg bg-muted" />
            <div className="h-56 rounded-lg bg-muted" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-6">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">Dashboard</h1>
        <Card className="p-5 text-center">
          <p className="mb-4 text-sm text-muted-foreground">Unable to load dashboard data</p>
          <Button onClick={fetchDashboardData}>Retry</Button>
        </Card>
      </div>
    );
  }

  const statByName = new Map(data.stats.map((s) => [s.name, s]));
  const totalBalance = statByName.get('Total Balance');
  const incomeStat = statByName.get('Income (This Month)');
  const expensesStat = statByName.get('Expenses (This Month)');
  const debtStat = statByName.get('Credit Card Debt');

  // The plan: what the month's budgets hold and what is left of it.
  const now = new Date();
  const totalBudget = data.budgets.reduce((sum, b) => sum + b.amount, 0);
  const totalSpent = data.budgets.reduce((sum, b) => sum + b.spent, 0);
  const available = totalBudget - totalSpent;
  const overallPercent =
    totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) : 0;
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = daysInMonth - now.getDate();
  const perDay = daysLeft > 0 && available > 0 ? available / daysLeft : null;

  const RING_RADIUS = 52;
  const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
  const ringProgress = (Math.min(100, Math.max(0, overallPercent)) / 100) * RING_CIRCUMFERENCE;

  return (
    <div className="space-y-6">
      {/* Screen title: quiet, one line, with the month's two entry points. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">Dashboard</h1>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" asChild>
            <a href="/dashboard/transactions?type=income">Add Income</a>
          </Button>
          <Button size="sm" asChild>
            <a href="/dashboard/transactions?type=expense">Add Expense</a>
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[306px_minmax(0,1fr)] lg:items-start">
        {/* Pinned accounts ledger: stays in view while the month scrolls. */}
        <Card className="order-2 p-5 lg:order-1 lg:sticky lg:top-6 lg:max-h-[calc(100vh-48px)] lg:overflow-y-auto">
          <h3 className="text-sm font-medium text-foreground">Accounts</h3>

          <div className="mt-4">
            <p className="text-xs text-muted-foreground">Total Balance</p>
            <p
              className={cn(
                'money mt-1 text-3xl font-semibold tracking-tight',
                (totalBalance?.value ?? 0) < 0
                  ? 'text-negative'
                  : (totalBalance?.value ?? 0) > 0
                    ? 'text-positive'
                    : 'text-muted-foreground'
              )}
              data-testid="stat-value-Total Balance"
            >
              {formatCurrency(totalBalance?.value ?? 0)}
            </p>
            {changeCaption(totalBalance)}
          </div>

          <div className="mt-5 space-y-3.5 border-t border-border pt-4">
            {data.accounts.length === 0 ? (
              <div className="text-sm text-muted-foreground">
                No accounts yet.{' '}
                <a
                  href="/dashboard/accounts"
                  className="text-foreground underline underline-offset-2 hover:no-underline"
                >
                  Add your first account
                </a>
                .
              </div>
            ) : (
              data.accounts.map((account) => (
                <div key={account.id} className="flex items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{account.name}</p>
                    <p className="truncate text-xs text-muted-foreground capitalize">
                      {account.type.toLowerCase()}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'money shrink-0 text-sm',
                      account.balance > 0
                        ? 'text-positive'
                        : account.balance < 0
                          ? 'text-negative'
                          : 'text-muted-foreground'
                    )}
                  >
                    {formatCurrency(account.balance, account.currency)}
                  </span>
                </div>
              ))
            )}
          </div>

          <div className="mt-5 border-t border-border pt-4">
            <p className="text-xs text-muted-foreground">Credit Card Debt</p>
            <p
              className={cn(
                'money mt-1 text-lg',
                (debtStat?.value ?? 0) > 0 ? 'text-negative' : 'text-muted-foreground'
              )}
              data-testid="stat-value-Credit Card Debt"
            >
              {formatCurrency(debtStat?.value ?? 0)}
            </p>
            {changeCaption(debtStat)}
          </div>

          <Button variant="outline" className="mt-5 w-full" asChild>
            <a href="/dashboard/accounts">Manage Accounts</a>
          </Button>
        </Card>

        {/* The month itself. */}
        <div className="order-1 min-w-0 space-y-6 lg:order-2">
          {/* Budget alerts: shown only when the user has alerts enabled and a
              budget is nearing or past its limit. */}
          {data.budgetAlerts.length > 0 && (
            <div
              role="alert"
              data-testid="budget-alert-banner"
              className={cn(
                'flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center',
                data.budgetAlerts.some((a) => a.level === 'over')
                  ? 'border-pill-negative-ink/20 bg-pill-negative-bg text-pill-negative-ink'
                  : 'border-pill-warning-ink/20 bg-pill-warning-bg text-pill-warning-ink'
              )}
            >
              <AlertTriangle aria-hidden="true" className="h-5 w-5 shrink-0" />
              <p className="text-sm" data-testid="budget-alert-message">
                {data.budgetAlerts
                  .map((a) =>
                    a.level === 'over'
                      ? `${a.category} is over budget at ${a.percentUsed}%`
                      : `${a.category} is at ${a.percentUsed}% of its budget`
                  )
                  .join('. ')}
                .
              </p>
              <Button variant="outline" size="sm" asChild className="sm:ml-auto">
                <a href="/dashboard/budgets">Review budgets</a>
              </Button>
            </div>
          )}

          {/* The plan card: what the month's budgets hold, what is left of it. */}
          <Card data-testid="budgets-widget-card" className="p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-foreground">Budgets This Month</h3>
              <Button variant="ghost" size="sm" asChild>
                <a href="/dashboard/budgets">Manage</a>
              </Button>
            </div>

            {data.budgets.length === 0 ? (
              <div className="py-10 text-center text-sm text-muted-foreground">
                No budgets yet.{' '}
                <a
                  href="/dashboard/budgets"
                  className="text-foreground underline underline-offset-2 hover:no-underline"
                >
                  Set a monthly budget
                </a>
                .
              </div>
            ) : (
              <div className="mt-4 flex flex-col gap-6 sm:flex-row sm:items-center">
                <div className="flex items-center gap-4">
                  <div className="relative h-28 w-28 shrink-0">
                    <svg
                      viewBox="0 0 120 120"
                      className="h-28 w-28 -rotate-90"
                      aria-hidden="true"
                    >
                      <circle
                        cx="60"
                        cy="60"
                        r={RING_RADIUS}
                        fill="none"
                        strokeWidth="10"
                        className="stroke-muted"
                      />
                      <circle
                        cx="60"
                        cy="60"
                        r={RING_RADIUS}
                        fill="none"
                        strokeWidth="10"
                        strokeLinecap="round"
                        strokeDasharray={`${ringProgress} ${RING_CIRCUMFERENCE}`}
                        className={cn(
                          'stroke-foreground',
                          overallPercent >= 100 && 'stroke-negative',
                          overallPercent >= 80 && overallPercent < 100 && 'stroke-warning'
                        )}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center px-2 text-center">
                      <p
                        title={formatCurrency(available)}
                        className={cn(
                          'money max-w-full text-sm font-semibold',
                          available < 0 ? 'text-negative' : 'text-foreground'
                        )}
                      >
                        {formatCompactMoney(available, currency)}
                      </p>
                      <p className="text-[11px] text-muted-foreground">available</p>
                    </div>
                  </div>
                  <div className="min-w-0">
                    {/* Stated in dollars, not percent: the per-category rows
                        below already carry the percentage figures. */}
                    <p className="text-sm font-medium text-foreground">
                      Spent{' '}
                      <span className="money text-negative">
                        {formatCurrency(totalSpent)}
                      </span>{' '}
                      of the {formatCurrency(totalBudget)} plan
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {perDay !== null
                        ? `About ${formatCurrency(perDay)} a day left for the rest of ${format(now, 'MMMM')}.`
                        : available <= 0
                          ? 'The whole plan is spent for this month.'
                          : 'Everything in the plan is still ahead.'}
                    </p>
                    <div className="mt-3 flex items-center gap-3 text-[11px] text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-foreground" aria-hidden="true" />
                        On track
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-warning" aria-hidden="true" />
                        Nearing
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-negative" aria-hidden="true" />
                        Over
                      </span>
                    </div>
                  </div>
                </div>

                <div className="min-w-0 flex-1 space-y-3.5">
                  {data.budgets.slice(0, 5).map((budget) => (
                    <div key={budget.id}>
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="flex min-w-0 items-center gap-2 font-medium text-foreground">
                          <span
                            className={cn(
                              'h-2 w-2 shrink-0 rounded-full',
                              budgetTone(budget.percentUsed)
                            )}
                            aria-hidden="true"
                          />
                          <span className="truncate">{budget.category}</span>
                        </span>
                        <span className="num shrink-0 text-xs text-muted-foreground">
                          {budget.percentUsed}%
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-label={`${budget.category} budget usage`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.min(100, budget.percentUsed)}
                        className="mt-1.5 h-1 w-full rounded-full bg-foreground/10"
                      >
                        <div
                          className={cn('h-1 rounded-full', budgetTone(budget.percentUsed))}
                          style={{ width: `${Math.min(100, budget.percentUsed)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* The month's two headline figures, with or without a plan. */}
            <div className="mt-5 grid grid-cols-2 gap-4 border-t border-border pt-4">
              <div>
                <p className="text-xs text-muted-foreground">Income (This Month)</p>
                <p
                  className="money mt-1 text-lg text-positive"
                  data-testid="stat-value-Income (This Month)"
                >
                  {formatCurrency(incomeStat?.value ?? 0)}
                </p>
                {changeCaption(incomeStat)}
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Expenses (This Month)</p>
                <p
                  className="money mt-1 text-lg text-negative"
                  data-testid="stat-value-Expenses (This Month)"
                >
                  {formatCurrency(expensesStat?.value ?? 0)}
                </p>
                {changeCaption(expensesStat)}
              </div>
            </div>
          </Card>

          {/* Recent activity and the bills that are coming. */}
          <div className="grid gap-6 md:grid-cols-2">
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium text-foreground">Recent Transactions</h3>
                <Button variant="ghost" size="sm" asChild>
                  <a href="/dashboard/transactions">View all</a>
                </Button>
              </div>
              <div className="mt-2">
                {data.recentTransactions.length === 0 ? (
                  <div className="py-10 text-center text-sm text-muted-foreground">
                    No transactions yet.{' '}
                    <a
                      href="/dashboard/transactions"
                      className="text-foreground underline underline-offset-2 hover:no-underline"
                    >
                      Add your first transaction
                    </a>
                    .
                  </div>
                ) : (
                  data.recentTransactions.map((txn) => (
                    <div
                      key={txn.id}
                      className="flex items-center justify-between gap-4 border-b border-border py-2.5 last:border-0"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">
                          {txn.merchant}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {txn.transfer ? 'Transfer' : txn.category} ·{' '}
                          {format(new Date(txn.date), 'MMM d, yyyy')}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'money shrink-0 text-sm',
                          txn.transfer
                            ? 'text-muted-foreground'
                            : txn.type === 'income'
                              ? 'text-positive'
                              : 'text-negative'
                        )}
                      >
                        {txn.transfer
                          ? formatCurrency(txn.amount)
                          : `${txn.type === 'income' ? '+' : ''}${formatCurrency(txn.amount)}`}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </Card>

            <Card data-testid="upcoming-bills-card" className="p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium text-foreground">Upcoming Bills</h3>
                <Button variant="ghost" size="sm" asChild>
                  <a href="/dashboard/recurring">Manage</a>
                </Button>
              </div>
              <div className="mt-2">
                {data.upcomingBills.length === 0 ? (
                  <div className="py-10 text-center text-sm text-muted-foreground">
                    No scheduled payments.{' '}
                    <a
                      href="/dashboard/recurring"
                      className="text-foreground underline underline-offset-2 hover:no-underline"
                    >
                      Create a recurring rule
                    </a>
                    .
                  </div>
                ) : (
                  data.upcomingBills.map((bill) => (
                    <div
                      key={bill.id}
                      className="flex items-center justify-between gap-4 border-b border-border py-2.5 last:border-0"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">{bill.name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {billDueLabel(bill.nextDate)} · {bill.account.toLowerCase()}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'money shrink-0 text-sm',
                          bill.amount >= 0 ? 'text-positive' : 'text-negative'
                        )}
                      >
                        {formatCurrency(bill.amount)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>

          {/* The charts, in ink: where the money went and how the month moved. */}
          <div className="grid gap-6 md:grid-cols-2">
            <SpendingByCategoryChart data={data.spendingByCategory} />
            <IncomeExpenseBarChart data={data.incomeExpenseData} />
            <CashFlowChart data={data.cashFlowData} />
            <NetWorthChart data={data.netWorthData} />
          </div>
        </div>
      </div>
    </div>
  );
}
