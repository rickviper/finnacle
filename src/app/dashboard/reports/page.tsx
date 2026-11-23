'use client';

import { useState, useEffect } from 'react';
import { useCurrency } from '@/components/currency-provider';
import { Loader2, RefreshCw, Download, FileText, TrendingUp, TrendingDown, X, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { CategoryDot } from '@/components/category-dot';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';
import { ALL_FILTER_VALUE } from '@/lib/utils';
import { SummaryContent } from '@/components/reports/SummaryContent';

interface Transaction {
  id: string;
  date: string;
  merchant: string;
  amount: number;
  type: 'income' | 'expense';
  category: string;
  account: string;
  accountType: string;
  notes: string;
  pending: boolean;
  isRecurring: boolean;
  createdAt: string;
}

interface SummaryReport {
  summary: {
    totalIncome: number;
    totalExpenses: number;
    netFlow: number;
    netWorth: number;
    byCategory: Array<{ categoryId: string; category: { id: string; name: string; color: string } | null; total: number }>;
    byAccount: Array<{ accountId: string; account: { id: string; name: string; type: string } | null; total: number }>;
  };
}

interface Account {
  id: string;
  name: string;
  type: string;
}

interface Category {
  id: string;
  name: string;
  color: string;
}

/** Filters applied to the reports API. */
interface ReportFilters {
  startDate: string;
  endDate: string;
  accountId: string;
  categoryId: string;
  format: 'csv' | 'json';
}

const INITIAL_FILTERS: ReportFilters = {
  startDate: '',
  endDate: '',
  accountId: '',
  categoryId: '',
  format: 'csv',
};

export default function ReportsPage() {
  const { formatCurrency } = useCurrency();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [summary, setSummary] = useState<SummaryReport | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [exporting, setExporting] = useState(false);
  const [generatingSummary, setGeneratingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState(false);
  const { toast } = useToast();

  const [filters, setFilters] = useState<ReportFilters>({
    startDate: '',
    endDate: '',
    accountId: '',
    categoryId: '',
    format: 'csv',
  });

  const fetchAccounts = async () => {
    try {
      const res = await fetch('/api/accounts');
      if (res.ok) {
        const data = await res.json();
        setAccounts(data.accounts || []);
      }
    } catch (error) {
      console.error('Failed to fetch accounts:', error);
    }
  };

  const fetchCategories = async () => {
    try {
      const res = await fetch('/api/categories');
      if (res.ok) {
        const data = await res.json();
        setCategories(data.categories || []);
      }
    } catch (error) {
      console.error('Failed to fetch categories:', error);
    }
  };

  const fetchSummary = async (activeFilters: ReportFilters) => {
    setGeneratingSummary(true);
    setSummaryError(false);
    try {
      const params = new URLSearchParams();
      if (activeFilters.startDate) params.set('startDate', activeFilters.startDate);
      if (activeFilters.endDate) params.set('endDate', activeFilters.endDate);
      if (activeFilters.accountId) params.set('accountId', activeFilters.accountId);
      if (activeFilters.categoryId) params.set('categoryId', activeFilters.categoryId);

      const res = await fetch(`/api/reports/transactions?${params.toString()}&format=json`);
      if (res.ok) {
        const data = await res.json();
        setTransactions(data.transactions || []);
      } else {
        setSummaryError(true);
        toast({
          title: 'Error',
          description: 'Failed to load the transaction list',
          variant: 'destructive',
        });
      }

      const summaryRes = await fetch('/api/reports/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'summary',
          startDate: activeFilters.startDate,
          endDate: activeFilters.endDate,
          accountId: activeFilters.accountId,
          categoryId: activeFilters.categoryId,
        }),
      });
      if (summaryRes.ok) {
        const data = await summaryRes.json();
        setSummary(data);
      } else {
        setSummaryError(true);
        toast({
          title: 'Error',
          description: 'Failed to load the financial summary',
          variant: 'destructive',
        });
      }
    } catch (error) {
      setSummaryError(true);
      console.error('Failed to fetch summary:', error);
      toast({
        title: 'Error',
        description: 'Failed to load the report data',
        variant: 'destructive',
      });
    } finally {
      setGeneratingSummary(false);
    }
  };

  // Load transactions, accounts, categories and the financial summary on mount
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      await Promise.all([fetchAccounts(), fetchCategories()]);
      if (!cancelled) {
        await fetchSummary(INITIAL_FILTERS);
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
    // fetchSummary is stable enough for the mount-only load; refreshing is
    // done explicitly through the Refresh button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleExport = async () => {
    setExporting(true);
    try {
      const params = new URLSearchParams();
      if (filters.startDate) params.set('startDate', filters.startDate);
      if (filters.endDate) params.set('endDate', filters.endDate);
      if (filters.accountId) params.set('accountId', filters.accountId);
      if (filters.categoryId) params.set('categoryId', filters.categoryId);
      params.set('format', filters.format);

      const res = await fetch(`/api/reports/transactions?${params.toString()}`);
      if (res.ok) {
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `transactions_${new Date().toISOString().split('T')[0]}.${filters.format}`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        toast({ title: 'Export complete', description: `Transactions exported as ${filters.format.toUpperCase()}` });
      } else {
        toast({ title: 'Export failed', description: 'Failed to export transactions', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Export failed', description: 'Failed to export transactions', variant: 'destructive' });
    } finally {
      setExporting(false);
    }
  };

  const clearFilters = () => {
    setFilters(INITIAL_FILTERS);
  };

  const hasActiveFilters = filters.startDate || filters.endDate || filters.accountId || filters.categoryId;

  const summaryCardContent = generatingSummary ? (
    <div className="flex justify-center py-8">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
    </div>
  ) : summaryError && !summary ? (
    <div className="flex flex-col items-center py-8 text-muted-foreground">
      <AlertCircle className="h-10 w-10 text-negative" />
      <p className="mt-3">Unable to load the financial summary.</p>
      <Button variant="outline" className="mt-4" onClick={() => fetchSummary(filters)}>
        Retry
      </Button>
    </div>
  ) : !summary ? (
    <div className="flex justify-center py-8">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
    </div>
  ) : (
    <SummaryContent summary={summary} />
  );

  const transactionsContent = transactions.length === 0 ? (
    <div className="text-center py-12">
      <FileText className="mx-auto h-12 w-12 text-muted-foreground" />
      <h3 className="mt-4 text-lg font-medium text-foreground">No transactions found</h3>
      <p className="mt-2 text-muted-foreground">Try adjusting your filters or add some transactions.</p>
    </div>
  ) : (
    <div className="space-y-3">
      {transactions.slice(0, 50).map(txn => (
        <div key={txn.id} className="flex items-center justify-between p-3 border rounded-lg hover:bg-secondary/50">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-secondary">
              {txn.type === 'income' ? (
                <TrendingUp className="h-5 w-5 text-positive" />
              ) : (
                <TrendingDown className="h-5 w-5 text-negative" />
              )}
            </div>
            <div>
              <p className="font-medium text-foreground">{txn.merchant || 'Unnamed'}</p>
              <p className="text-sm text-muted-foreground">
                {txn.category} • {txn.account} • {format(new Date(txn.date), 'MMM d, yyyy')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <span className={`money font-semibold ${txn.type === 'income' ? 'text-positive' : 'text-negative'}`}>
              {txn.type === 'income' ? '+' : ''}{formatCurrency(txn.amount)}
            </span>
            {txn.isRecurring && <Badge variant="secondary" className="text-xs">Recurring</Badge>}
            {txn.pending && <Badge variant="outline" className="text-xs">Pending</Badge>}
          </div>
        </div>
      ))}
      {transactions.length > 50 && (
        <p className="text-center text-sm text-muted-foreground mt-4">
          Showing 50 of {transactions.length} transactions. Export to get all.
        </p>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">Reports & Exports</h1>
          <p className="text-sm text-muted-foreground">Generate financial reports and export transaction data</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => fetchSummary(filters)} disabled={generatingSummary}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Refresh
          </Button>
          <Button onClick={handleExport} disabled={exporting}>
            <Download className="mr-2 h-4 w-4" />
            Export {filters.format.toUpperCase()}
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Filters</CardTitle>
          <CardDescription>Filter transactions by date range, account, and category</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-4">
            <div>
              <Label htmlFor="startDate">Start Date</Label>
              <Input
                id="startDate"
                type="date"
                value={filters.startDate}
                onChange={e => setFilters({ ...filters, startDate: e.target.value })}
                data-testid="report-start-date"
              />
            </div>
            <div>
              <Label htmlFor="endDate">End Date</Label>
              <Input
                id="endDate"
                type="date"
                value={filters.endDate}
                onChange={e => setFilters({ ...filters, endDate: e.target.value })}
                data-testid="report-end-date"
              />
            </div>
            <div>
              <Label htmlFor="accountId">Account</Label>
              <Select value={filters.accountId || ALL_FILTER_VALUE} onValueChange={v => setFilters({ ...filters, accountId: v === ALL_FILTER_VALUE ? '' : v })}>
                <SelectTrigger className="w-full" data-testid="report-account-select"><SelectValue placeholder="All accounts" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_FILTER_VALUE}>All accounts</SelectItem>
                  {accounts.map(acc => (
                    <SelectItem key={acc.id} value={acc.id}>{acc.name} ({acc.type})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="categoryId">Category</Label>
              <Select value={filters.categoryId || ALL_FILTER_VALUE} onValueChange={v => setFilters({ ...filters, categoryId: v === ALL_FILTER_VALUE ? '' : v })}>
                <SelectTrigger className="w-full" data-testid="report-category-select"><SelectValue placeholder="All categories" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_FILTER_VALUE}>All categories</SelectItem>
                  {categories.map(cat => (
                    <SelectItem key={cat.id} value={cat.id}>
                      <span className="flex items-center gap-2">
                        <CategoryDot color={cat.color} className="h-3 w-3" />
                        {cat.name}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-4">
            <div>
              <Label htmlFor="format">Export Format</Label>
              <Select value={filters.format} onValueChange={v => setFilters({ ...filters, format: v as 'csv' | 'json' })}>
                <SelectTrigger className="w-full"><SelectValue placeholder="Format" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="csv">CSV</SelectItem>
                  <SelectItem value="json">JSON</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {hasActiveFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <X className="mr-2 h-4 w-4" />
              Clear all filters
            </Button>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Financial Summary</CardTitle>
            {generatingSummary && <Loader2 className="h-4 w-4 animate-spin" />}
          </div>
        </CardHeader>
        <CardContent>{summaryCardContent}</CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Transactions</CardTitle>
            <Badge variant="outline">{transactions.length} transactions</Badge>
          </div>
        </CardHeader>
        <CardContent>{transactionsContent}</CardContent>
      </Card>
    </div>
  );
}