'use client';

import { Wallet } from 'lucide-react';
import { SpendingByCategoryChart, IncomeExpenseBarChart } from '@/components/charts';
import { CategoryDot } from '@/components/category-dot';
import { useCurrency } from '@/components/currency-provider';

interface SummaryData {
  totalIncome: number;
  totalExpenses: number;
  netFlow: number;
  netWorth: number;
  byCategory: Array<{ categoryId: string; category: { id: string; name: string; color: string } | null; total: number }>;
  byAccount: Array<{ accountId: string; account: { id: string; name: string; type: string } | null; total: number }>;
  byMonth?: Array<{ month: string; income: number; expense: number }>;
}

interface SummaryContentProps {
  summary: { summary: SummaryData };
}

export function SummaryContent({ summary }: SummaryContentProps) {
  const { formatCurrency } = useCurrency();
  const netFlow = summary.summary.netFlow;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-4">
        <div className="p-4 border rounded-lg" data-testid="summary-total-income">
          <p className="text-sm text-muted-foreground">Total Income</p>
          <p className="money mt-1 text-2xl font-semibold text-positive">{formatCurrency(summary.summary.totalIncome)}</p>
        </div>
        <div className="p-4 border rounded-lg" data-testid="summary-total-expenses">
          <p className="text-sm text-muted-foreground">Total Expenses</p>
          <p className="money mt-1 text-2xl font-semibold text-negative">{formatCurrency(summary.summary.totalExpenses)}</p>
        </div>
        <div className="p-4 border rounded-lg" data-testid="summary-net-flow">
          <p className="text-sm text-muted-foreground">Net Flow</p>
          <p className={`money mt-1 text-2xl font-semibold ${netFlow >= 0 ? 'text-positive' : 'text-negative'}`}>
            {netFlow >= 0 ? '+' : ''}{formatCurrency(netFlow)}
          </p>
        </div>
        <div className="p-4 border rounded-lg" data-testid="summary-net-worth">
          <p className="text-sm text-muted-foreground">Net Worth</p>
          <p className="money mt-1 text-2xl font-semibold text-foreground">{formatCurrency(summary.summary.netWorth)}</p>
        </div>
      </div>

      {(summary.summary.byMonth?.length ?? 0) > 0 && (
        <div>
          <h3 className="mb-4 text-sm font-medium text-foreground">Income vs Expenses over time</h3>
          <IncomeExpenseBarChart data={summary.summary.byMonth!} hideHeader />
        </div>
      )}

      <div>
        <h3 className="mb-4 text-sm font-medium text-foreground">Spending by Category</h3>
        {summary.summary.byCategory.length > 0 && (
          <div className="mb-4">
            <SpendingByCategoryChart
              hideHeader
              data={summary.summary.byCategory.map((item) => ({
                category: item.category?.name || 'Uncategorized',
                amount: item.total,
                color: item.category?.color || '#6b6b6b',
              }))}
            />
          </div>
        )}
        <div className="space-y-2" data-testid="category-breakdown-list">
          {summary.summary.byCategory.map((item, i) => (
            <div key={i} className="flex items-center justify-between p-3 border rounded-lg" data-testid="category-breakdown-row">
              <div className="flex items-center gap-3">
                {item.category && <CategoryDot color={item.category.color} className="h-3 w-3" />}
                <span className="text-foreground">{item.category?.name || 'Uncategorized'}</span>
              </div>
              <span className="money font-medium text-negative">{formatCurrency(item.total)}</span>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h3 className="mb-4 text-sm font-medium text-foreground">By Account</h3>
        <div className="space-y-2">
          {summary.summary.byAccount.map((item, i) => (
            <div key={i} className="flex items-center justify-between gap-4 p-3 border rounded-lg">
              <div className="flex min-w-0 items-center gap-3">
                <Wallet className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="truncate text-foreground">{item.account?.name || 'Unknown'}</span>
                {item.account?.type && (
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {item.account.type}
                  </span>
                )}
              </div>
              <span className={`money font-medium ${item.total >= 0 ? 'text-positive' : 'text-negative'}`}>{formatCurrency(item.total)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
