'use client';

import { useState, useEffect, useCallback } from 'react';
import { useCurrency } from '@/components/currency-provider';
import { format } from 'date-fns';
import { Plus, Search, ChevronDown, ChevronUp, Edit, Trash2, Loader2, ArrowLeftRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from '@/components/ui/form';
import { Badge } from '@/components/ui/badge';
import { CategoryDot } from '@/components/category-dot';
import { ALL_FILTER_VALUE, cn } from '@/lib/utils';
import { isValidDateOnly, parseDateOnly, toLocalDateInputValue } from '@/lib/dates';
import { useToast } from '@/hooks/use-toast';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

const transactionSchema = z.object({
  accountId: z.string().min(1, 'Account is required'),
  amount: z.number({ error: 'Amount is required' }),
  date: z
    .string()
    .min(1, 'Date is required')
    .refine(isValidDateOnly, 'Enter a real calendar date'),
  type: z.enum(['income', 'expense']).default('expense'),
  merchant: z.string().optional(),
  notes: z.string().optional(),
  categoryId: z.string().optional(),
  isRecurring: z.boolean().default(false),
  pending: z.boolean().default(false),
});

// The form holds the raw input values; the schema validates and normalises
// them. `z.input` is what the fields hold, `z.output` is what is submitted.
type TransactionFormInput = z.input<typeof transactionSchema>;
type TransactionForm = z.output<typeof transactionSchema>;

const transferFormSchema = z
  .object({
    fromAccountId: z.string().min(1, 'Choose the account to move money from'),
    toAccountId: z.string().min(1, 'Choose the account to move money to'),
    amount: z.number({ error: 'Amount is required' }).positive('Amount must be greater than zero'),
    date: z
    .string()
    .min(1, 'Date is required')
    .refine(isValidDateOnly, 'Enter a real calendar date'),
    notes: z.string().optional(),
  })
  .refine((data) => data.fromAccountId !== data.toAccountId, {
    message: 'Choose two different accounts',
    path: ['toAccountId'],
  });

type TransferFormInput = z.input<typeof transferFormSchema>;
type TransferFormValues = z.output<typeof transferFormSchema>;

interface Transaction {
  id: string;
  date: string;
  merchant: string | null;
  amount: number;
  category: { id: string; name: string; color: string; icon: string | null } | null;
  account: { id: string; name: string; type: string };
  pending: boolean;
  isRecurring: boolean;
  notes: string | null;
  transferId: string | null;
  transferAccountId: string | null;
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
  icon: string | null;
}

interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export default function TransactionsPage() {
  const { formatCurrency } = useCurrency();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    limit: 25,
    total: 0,
    totalPages: 0,
    hasNext: false,
    hasPrev: false,
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense' | 'transfer'>('all');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [accountFilter, setAccountFilter] = useState('');
  const [sortField, setSortField] = useState<'date' | 'amount' | 'merchant'>('date');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [transferDialogOpen, setTransferDialogOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();

  // Debounce the search input: `search` (used by the query) only updates
  // after the user stops typing for 300ms.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput);
      setPagination(p => ({ ...p, page: 1 }));
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const form = useForm<TransactionFormInput, unknown, TransactionForm>({
    resolver: zodResolver(transactionSchema),
    defaultValues: {
      accountId: '',
      amount: 0,
      date: toLocalDateInputValue(new Date()),
      type: 'expense',
      merchant: '',
      notes: '',
      categoryId: '',
      isRecurring: false,
      pending: false,
    },
  });

  const transferForm = useForm<TransferFormInput, unknown, TransferFormValues>({
    resolver: zodResolver(transferFormSchema),
    defaultValues: {
      fromAccountId: '',
      toAccountId: '',
      amount: 0,
      date: toLocalDateInputValue(new Date()),
      notes: '',
    },
  });

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: pagination.page.toString(),
        limit: pagination.limit.toString(),
        sortField,
        sortOrder,
        ...(accountFilter && { accountId: accountFilter }),
        ...(categoryFilter && { categoryId: categoryFilter }),
        ...(search && { search }),
        ...(typeFilter !== 'all' && { type: typeFilter }),
      });

      const [transactionsRes, accountsRes, categoriesRes] = await Promise.all([
        fetch(`/api/transactions?${params}`),
        fetch('/api/accounts'),
        fetch('/api/categories'),
      ]);

      if (transactionsRes.ok) {
        const data = await transactionsRes.json();
        setTransactions(data.transactions || []);
        setPagination((prev) => data.pagination || prev);
      }

      if (accountsRes.ok) {
        const data = await accountsRes.json();
        setAccounts(data.accounts || []);
      }

      if (categoriesRes.ok) {
        const data = await categoriesRes.json();
        setCategories(data.categories || []);
      }
    } catch (error) {
      console.error('Failed to fetch data:', error);
      toast({ title: 'Error', description: 'Failed to load data', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [pagination.page, pagination.limit, accountFilter, categoryFilter, search, typeFilter, sortField, sortOrder, toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Dashboard shortcuts carry the intended type in the URL. Open the form
  // once on arrival instead of treating both shortcuts as plain navigation.
  useEffect(() => {
    const type = new URLSearchParams(window.location.search).get('type');
    if (type !== 'income' && type !== 'expense') return;
    setEditingTransaction(null);
    form.reset({
      date: toLocalDateInputValue(new Date()),
      type,
    });
    setDialogOpen(true);
  }, [form]);

  const handleSubmit = async (data: TransactionForm) => {
    setIsSubmitting(true);
    try {
      const url = editingTransaction ? `/api/transactions/${editingTransaction.id}` : '/api/transactions';
      const method = editingTransaction ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...data,
          date: parseDateOnly(data.date)!.toISOString(),
          amount: data.type === 'expense' ? -Math.abs(data.amount) : Math.abs(data.amount),
        }),
      });

      if (res.ok) {
        toast({ title: editingTransaction ? 'Transaction updated' : 'Transaction created' });
        setDialogOpen(false);
        setEditingTransaction(null);
        form.reset({ date: toLocalDateInputValue(new Date()) });
        fetchData();
      } else {
        const err = await res.json();
        toast({ title: 'Error', description: err.error || 'Failed to save transaction', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to save transaction', variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEdit = (txn: Transaction) => {
    setEditingTransaction(txn);
    form.reset({
      accountId: txn.account.id,
      amount: Math.abs(txn.amount),
      date: toLocalDateInputValue(new Date(txn.date)),
      type: txn.amount >= 0 ? 'income' : 'expense',
      merchant: txn.merchant || '',
      notes: txn.notes || '',
      categoryId: txn.category?.id || '',
      isRecurring: txn.isRecurring,
      pending: txn.pending,
    });
    setDialogOpen(true);
  };

  const handleDelete = async (txn: Transaction) => {
    const isTransfer = Boolean(txn.transferId);
    if (!confirm(isTransfer ? 'Delete this transfer? Both sides will be removed.' : 'Delete this transaction?')) return;

    try {
      const res = await fetch(`/api/transactions/${txn.id}`, { method: 'DELETE' });
      if (res.ok) {
        toast({ title: isTransfer ? 'Transfer deleted' : 'Transaction deleted' });
        fetchData();
      } else {
        toast({ title: 'Error', description: 'Failed to delete transaction', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to delete transaction', variant: 'destructive' });
    }
  };

  const handleSort = (field: 'date' | 'amount' | 'merchant') => {
    if (sortField === field) setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortOrder('desc'); }
    // A new ordering starts from the first page.
    setPagination(p => ({ ...p, page: 1 }));
  };

  const handleNew = () => {
    setEditingTransaction(null);
    form.reset({ date: toLocalDateInputValue(new Date()), type: 'expense' });
    setDialogOpen(true);
  };

  const handleNewTransfer = () => {
    transferForm.reset({
      fromAccountId: '',
      toAccountId: '',
      amount: 0,
      date: toLocalDateInputValue(new Date()),
      notes: '',
    });
    setTransferDialogOpen(true);
  };

  const handleTransferSubmit = async (data: TransferFormValues) => {
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromAccountId: data.fromAccountId,
          toAccountId: data.toAccountId,
          amount: data.amount,
          date: parseDateOnly(data.date)!.toISOString(),
          notes: data.notes || null,
        }),
      });

      if (res.ok) {
        toast({ title: 'Transfer created' });
        setTransferDialogOpen(false);
        fetchData();
      } else {
        const err = await res.json();
        toast({ title: 'Error', description: err.error || 'Failed to create transfer', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to create transfer', variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">Transactions</h1>
          <p className="text-sm text-muted-foreground">View and manage your transactions</p>
        </div>
        <div className="flex gap-2">
          <Dialog open={transferDialogOpen} onOpenChange={setTransferDialogOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" onClick={handleNewTransfer} data-testid="add-transfer-button">
                <ArrowLeftRight className="mr-2 h-4 w-4" />
                Transfer
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[440px]">
              <Form
                form={transferForm}
                onSubmit={transferForm.handleSubmit(handleTransferSubmit)}
                className="space-y-4"
                data-testid="transfer-form"
              >
                <DialogHeader>
                  <DialogTitle>New Transfer</DialogTitle>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                  <FormField
                    control={transferForm.control}
                    name="fromAccountId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>From account</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value || undefined} disabled={isSubmitting}>
                          <FormControl>
                            <SelectTrigger data-testid="transfer-from-select">
                              <SelectValue placeholder="Select account" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {accounts.map(account => (
                              <SelectItem key={account.id} value={account.id}>
                                {account.name} ({account.type})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={transferForm.control}
                    name="toAccountId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>To account</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value || undefined} disabled={isSubmitting}>
                          <FormControl>
                            <SelectTrigger data-testid="transfer-to-select">
                              <SelectValue placeholder="Select account" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {accounts.map(account => (
                              <SelectItem key={account.id} value={account.id}>
                                {account.name} ({account.type})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <div className="grid grid-cols-2 gap-4">
                    <FormField
                      control={transferForm.control}
                      name="amount"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Amount</FormLabel>
                          <FormControl>
                            <Input type="number" step="0.01" min="0.01" placeholder="0.00" {...field} onChange={(e) => field.onChange(e.target.valueAsNumber)} disabled={isSubmitting} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={transferForm.control}
                      name="date"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Date</FormLabel>
                          <FormControl>
                            <Input type="date" {...field} disabled={isSubmitting} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                  <FormField
                    control={transferForm.control}
                    name="notes"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Notes</FormLabel>
                        <FormControl>
                          <Input placeholder="Optional notes" {...field} disabled={isSubmitting} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                <DialogFooter>
                  <Button type="submit" disabled={isSubmitting} data-testid="transfer-submit-button">
                    {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Transfer'}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setTransferDialogOpen(false)}>
                    Cancel
                  </Button>
                </DialogFooter>
              </Form>
            </DialogContent>
          </Dialog>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button onClick={handleNew} data-testid="add-transaction-button">
              <Plus className="mr-2 h-4 w-4" />
              Add Transaction
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[500px]">
            <Form form={form} onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4" data-testid="transaction-form">
                <DialogHeader>
                  <DialogTitle>{editingTransaction ? 'Edit Transaction' : 'New Transaction'}</DialogTitle>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                  <FormField
                    control={form.control}
                    name="accountId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Account</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value || undefined} disabled={isSubmitting}>
                          <FormControl>
                            <SelectTrigger data-testid="account-select">
                              <SelectValue placeholder="Select account" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {accounts.map(account => (
                              <SelectItem key={account.id} value={account.id}>
                                {account.name} ({account.type})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <div className="grid grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="type"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Type</FormLabel>
                          <FormControl>
                            <Select
                              value={field.value}
                              onValueChange={field.onChange}
                              disabled={isSubmitting}
                            >
                              <SelectTrigger data-testid="transaction-type-select">
                                <SelectValue placeholder="Select type" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="expense">Expense</SelectItem>
                                <SelectItem value="income">Income</SelectItem>
                              </SelectContent>
                            </Select>
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="amount"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Amount</FormLabel>
                          <FormControl>
                            <Input type="number" step="0.01" min="0.01" placeholder="0.00" {...field} onChange={(e) => field.onChange(e.target.valueAsNumber)} disabled={isSubmitting} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="date"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Date</FormLabel>
                          <FormControl>
                            <Input type="date" {...field} disabled={isSubmitting} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                  <FormField
                    control={form.control}
                    name="merchant"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Merchant</FormLabel>
                        <FormControl>
                          <Input placeholder="Whole Foods" {...field} disabled={isSubmitting} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="notes"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Notes</FormLabel>
                        <FormControl>
                          <Input placeholder="Optional notes" {...field} disabled={isSubmitting} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="categoryId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Category</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value || undefined} disabled={isSubmitting}>
                          <FormControl>
                            <SelectTrigger data-testid="category-select">
                              <SelectValue placeholder="Select category" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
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
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <div className="grid grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="isRecurring"
                      render={({ field }) => (
                        <FormItem className="flex items-center space-x-2">
                          <FormControl>
                            <input
                              type="checkbox"
                              checked={field.value}
                              onChange={e => field.onChange(e.target.checked)}
                              className="h-4 w-4 rounded border-input"
                              disabled={isSubmitting}
                            />
                          </FormControl>
                          <FormLabel>Recurring</FormLabel>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="pending"
                      render={({ field }) => (
                        <FormItem className="flex items-center space-x-2">
                          <FormControl>
                            <input
                              type="checkbox"
                              checked={field.value}
                              onChange={e => field.onChange(e.target.checked)}
                              className="h-4 w-4 rounded border-input"
                              disabled={isSubmitting}
                            />
                          </FormControl>
                          <FormLabel>Pending</FormLabel>
                        </FormItem>
                      )}
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button type="submit" disabled={isSubmitting} data-testid="transaction-submit-button">
                    {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Save'}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => { setDialogOpen(false); setEditingTransaction(null); form.reset({ date: toLocalDateInputValue(new Date()) }); }}>
                    Cancel
                  </Button>
                </DialogFooter>
            </Form>
          </DialogContent>
          </Dialog>
        </div>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="relative w-full flex-1 sm:max-w-xs">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground h-4 w-4" />
              <Input
                placeholder="Search transactions…"
                value={searchInput}
                onChange={e => setSearchInput(e.target.value)}
                className="pl-10"
                data-testid="transactions-search"
              />
            </div>
            <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap">
              <Select value={typeFilter} onValueChange={v => { setTypeFilter(v as 'all' | 'income' | 'expense' | 'transfer'); setPagination(p => ({ ...p, page: 1 })); }}>
                <SelectTrigger className="w-full sm:w-[160px]" data-testid="transactions-type-filter">
                  <SelectValue placeholder="All Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  <SelectItem value="income">Income</SelectItem>
                  <SelectItem value="expense">Expense</SelectItem>
                  <SelectItem value="transfer">Transfers</SelectItem>
                </SelectContent>
              </Select>
              <Select value={categoryFilter || ALL_FILTER_VALUE} onValueChange={v => { setCategoryFilter(v === ALL_FILTER_VALUE ? '' : v); setPagination(p => ({ ...p, page: 1 })); }}>
                <SelectTrigger className="w-full sm:w-[180px]" data-testid="transactions-category-filter">
                  <SelectValue placeholder="All Categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_FILTER_VALUE}>All Categories</SelectItem>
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
              <Select value={accountFilter || ALL_FILTER_VALUE} onValueChange={v => { setAccountFilter(v === ALL_FILTER_VALUE ? '' : v); setPagination(p => ({ ...p, page: 1 })); }}>
                <SelectTrigger className="w-full sm:w-[180px]" data-testid="transactions-account-filter">
                  <SelectValue placeholder="All Accounts" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_FILTER_VALUE}>All Accounts</SelectItem>
                  {accounts.map(acc => (
                    <SelectItem key={acc.id} value={acc.id}>{acc.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border overflow-x-auto" data-testid="transactions-table">
            {loading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
              </div>
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="cursor-pointer" onClick={() => handleSort('date')} data-testid="sort-date">
                        Date <span className="ml-1">{sortField === 'date' ? (sortOrder === 'asc' ? <ChevronUp className="h-4 w-4 inline" /> : <ChevronDown className="h-4 w-4 inline" />) : ''}</span>
                      </TableHead>
                      <TableHead>Merchant</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Account</TableHead>
                      <TableHead className="text-right cursor-pointer" onClick={() => handleSort('amount')} data-testid="sort-amount">
                        Amount <span className="ml-1">{sortField === 'amount' ? (sortOrder === 'asc' ? <ChevronUp className="h-4 w-4 inline" /> : <ChevronDown className="h-4 w-4 inline" />) : ''}</span>
                      </TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {transactions.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                          No transactions found
                        </TableCell>
                      </TableRow>
                    ) : (
                      transactions.map(txn => (
                        <TableRow key={txn.id}>
                          <TableCell className="whitespace-nowrap text-muted-foreground">{format(new Date(txn.date), 'MMM d, yyyy')}</TableCell>
                          <TableCell className="font-medium text-foreground">{txn.merchant || 'Unnamed'}</TableCell>
                          <TableCell>
                            <Badge variant="outline" className="gap-1">
                              {txn.category ? (
                                <>
                                  <CategoryDot color={txn.category.color} className="h-2 w-2" />
                                  {txn.category.name}
                                </>
                              ) : (
                                <span className="text-muted-foreground">Uncategorized</span>
                              )}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-muted-foreground">{txn.account.name}</TableCell>
                          <TableCell
                            className={cn(
                              'money text-right font-semibold',
                              txn.transferId
                                ? 'text-muted-foreground'
                                : txn.amount >= 0
                                  ? 'text-positive'
                                  : 'text-negative'
                            )}
                          >
                            {txn.transferId ? '' : txn.amount >= 0 ? '+' : ''}
                            {formatCurrency(txn.amount)}
                          </TableCell>
                          <TableCell>
                            {txn.transferId && <Badge variant="outline">Transfer</Badge>}
                            {txn.pending && <Badge variant="warning">Pending</Badge>}
                            {txn.isRecurring && <Badge variant="info" className="ml-1">Recurring</Badge>}
                          </TableCell>
                          <TableCell className="text-right">
                            {!txn.transferId && (
                              <Button variant="ghost" size="icon" onClick={() => handleEdit(txn)} disabled={isSubmitting} aria-label={`Edit transaction at ${txn.merchant || 'Unnamed'}`}>
                                <Edit className="h-4 w-4" />
                              </Button>
                            )}
                            <Button variant="ghost" size="icon" onClick={() => handleDelete(txn)} disabled={isSubmitting} aria-label={txn.transferId ? `Delete transfer from ${txn.account.name}` : `Delete transaction at ${txn.merchant || 'Unnamed'}`}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </>
            )}
          </div>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              Showing {pagination.total === 0 ? 0 : ((pagination.page - 1) * pagination.limit) + 1} to {Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total} transactions
            </p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setPagination(p => ({ ...p, page: p.page - 1 }))} disabled={!pagination.hasPrev || loading}>
                Previous
              </Button>
              <Button variant="outline" size="sm" onClick={() => setPagination(p => ({ ...p, page: p.page + 1 }))} disabled={!pagination.hasNext || loading}>
                Next
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}