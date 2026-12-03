'use client';

import { useState, useEffect, useCallback } from 'react';
import { useCurrency } from '@/components/currency-provider';
import { Plus, Edit, Trash2, Loader2, ChevronLeft, ChevronRight, AlertTriangle, CheckCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from '@/components/ui/form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Progress } from '@/components/ui/progress';
import { CategoryDot } from '@/components/category-dot';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

const budgetSchema = z.object({
  categoryId: z.string().min(1, 'Category is required'),
  amount: z.number({ error: 'Amount is required' }).positive('Amount must be positive'),
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
  rollover: z.boolean().default(false),
});

// The form holds the raw input values; the schema validates and normalises
// them. `z.input` is what the fields hold, `z.output` is what is submitted.
type BudgetFormInput = z.input<typeof budgetSchema>;
type BudgetForm = z.output<typeof budgetSchema>;

interface Budget {
  id: string;
  categoryId: string;
  category: { id: string; name: string; color: string; icon: string | null } | null;
  /** The base amount the user chose. */
  amount: number;
  /** Leftover funds carried from the previous month (0 when rollover is off). */
  rolloverAmount?: number;
  /** The effective budget: amount + rolloverAmount. */
  totalAmount?: number;
  spent: number;
  month: number;
  year: number;
  rollover: boolean;
}

interface Category {
  id: string;
  name: string;
  color: string;
  icon: string | null;
}

const months = [
  { value: 1, label: 'January' }, { value: 2, label: 'February' }, { value: 3, label: 'March' },
  { value: 4, label: 'April' }, { value: 5, label: 'May' }, { value: 6, label: 'June' },
  { value: 7, label: 'July' }, { value: 8, label: 'August' }, { value: 9, label: 'September' },
  { value: 10, label: 'October' }, { value: 11, label: 'November' }, { value: 12, label: 'December' },
];

const currentYear = new Date().getFullYear();
const years = Array.from({ length: 5 }, (_, i) => currentYear - 2 + i);

function getStatusColor(percent: number) {
  if (percent >= 100) return 'bg-negative';
  if (percent >= 80) return 'bg-warning';
  return 'bg-foreground';
}

function getStatusIcon(percent: number) {
  if (percent >= 100) return <AlertTriangle className="h-4 w-4 text-negative" />;
  if (percent >= 80) return <AlertTriangle className="h-4 w-4 text-warning" />;
  return <CheckCircle className="h-4 w-4 text-foreground" />;
}

export default function BudgetsPage() {
  const { formatCurrency } = useCurrency();
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [year, setYear] = useState(currentYear);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<Budget | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [budgetsRes, categoriesRes] = await Promise.all([
        fetch(`/api/budgets?month=${month}&year=${year}`),
        fetch('/api/categories'),
      ]);

      if (budgetsRes.ok) {
        const data = await budgetsRes.json();
        setBudgets(data.budgets || []);
      }

      if (categoriesRes.ok) {
        const data = await categoriesRes.json();
        setCategories(data.categories || []);
      }
    } catch (error) {
      console.error('Failed to fetch budgets:', error);
      toast({ title: 'Error', description: 'Failed to load budgets', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [month, year, toast]);

  // Refetch whenever the month or year changes
  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const filteredBudgets = budgets;
  const totalBudgeted = filteredBudgets.reduce(
    (sum, b) => sum + (b.totalAmount ?? b.amount),
    0
  );
  const totalSpent = filteredBudgets.reduce((sum, b) => sum + b.spent, 0);
  const totalRemaining = totalBudgeted - totalSpent;

  const form = useForm<BudgetFormInput, unknown, BudgetForm>({
    resolver: zodResolver(budgetSchema),
    defaultValues: {
      categoryId: '',
      amount: 0,
      month,
      year,
      rollover: false,
    },
  });

  const handleSubmit = async (data: BudgetForm) => {
    setIsSubmitting(true);
    try {
      const url = editingBudget ? `/api/budgets/${editingBudget.id}` : '/api/budgets';
      const method = editingBudget ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });

      if (res.ok) {
        toast({ title: editingBudget ? 'Budget updated' : 'Budget created' });
        setDialogOpen(false);
        setEditingBudget(null);
        form.reset({ month, year, amount: 0 });
        fetchData();
      } else {
        const err = await res.json();
        toast({ title: 'Error', description: err.error || 'Failed to save budget', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to save budget', variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEdit = (budget: Budget) => {
    setEditingBudget(budget);
    form.reset({
      categoryId: budget.categoryId,
      amount: budget.amount,
      month: budget.month,
      year: budget.year,
      rollover: budget.rollover,
    });
    setDialogOpen(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this budget?')) return;

    try {
      const res = await fetch(`/api/budgets/${id}`, { method: 'DELETE' });
      if (res.ok) {
        toast({ title: 'Budget deleted' });
        fetchData();
      } else {
        toast({ title: 'Error', description: 'Failed to delete budget', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to delete budget', variant: 'destructive' });
    }
  };

  const handleNew = () => {
    setEditingBudget(null);
    form.reset({ month, year, amount: 0 });
    setDialogOpen(true);
  };

  const prevMonth = () => {
    if (month === 1) { setMonth(12); setYear(y => y - 1); }
    else setMonth(m => m - 1);
  };

  const nextMonth = () => {
    if (month === 12) { setMonth(1); setYear(y => y + 1); }
    else setMonth(m => m + 1);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-foreground">Budgets</h1>
            <p className="text-sm text-muted-foreground">Track your spending against monthly budgets</p>
          </div>
          {/* Month stepper stays on one line on a phone; Add Budget wraps below. */}
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-nowrap">
            <Button variant="outline" size="icon" onClick={prevMonth} disabled={loading} aria-label="Previous month"><ChevronLeft className="h-4 w-4" /></Button>
            <Select value={String(month)} onValueChange={v => setMonth(parseInt(v))} disabled={loading}>
              <SelectTrigger className="min-w-0 flex-1 sm:w-[140px] sm:flex-none"><SelectValue placeholder="Month" /></SelectTrigger>
              <SelectContent>
                {months.map(m => <SelectItem key={m.value} value={m.value.toString()}>{m.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={String(year)} onValueChange={v => setYear(parseInt(v))} disabled={loading}>
              <SelectTrigger className="w-[92px]"><SelectValue placeholder="Year" /></SelectTrigger>
              <SelectContent>
                {years.map(y => <SelectItem key={y} value={y.toString()}>{y}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button variant="outline" size="icon" onClick={nextMonth} disabled={loading} aria-label="Next month"><ChevronRight className="h-4 w-4" /></Button>
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger data-testid="add-budget-button" asChild>
                <Button onClick={handleNew} className="w-full sm:w-auto"><Plus className="mr-2 h-4 w-4" />Add Budget</Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[500px]" data-testid="dialog-content">
                <Form form={form} onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4" data-testid="budget-form">
                    <DialogHeader>
                      <DialogTitle>{editingBudget ? 'Edit Budget' : 'New Budget'}</DialogTitle>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                      <FormField
                        control={form.control}
                        name="categoryId"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Category</FormLabel>
                            <Select onValueChange={field.onChange} value={field.value || undefined} disabled={isSubmitting}>
                              <FormControl><SelectTrigger data-testid="budget-category-select"><SelectValue placeholder="Select category" /></SelectTrigger></FormControl>
                              <SelectContent>
                                {categories.map(cat => (
                                  <SelectItem key={cat.id} value={cat.id} data-testid="budget-category-option">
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
                          name="amount"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Amount</FormLabel>
                              <FormControl><Input type="number" step="0.01" min="0.01" placeholder="0.00" {...field} onChange={(e) => field.onChange(e.target.valueAsNumber)} disabled={isSubmitting} data-testid="budget-amount-input" /></FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name="month"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Month</FormLabel>
                              <FormControl>
                                <Select onValueChange={(v) => field.onChange(Number(v))} value={String(field.value)} disabled={isSubmitting}>
                                  <SelectTrigger data-testid="budget-month-select"><SelectValue placeholder="Month" /></SelectTrigger>
                                  <SelectContent>
                                    {months.map(m => <SelectItem key={m.value} value={m.value.toString()}>{m.label}</SelectItem>)}
                                  </SelectContent>
                                </Select>
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <FormField
                          control={form.control}
                          name="year"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Year</FormLabel>
                              <FormControl>
                                <Select onValueChange={(v) => field.onChange(Number(v))} value={String(field.value)} disabled={isSubmitting}>
                                  <SelectTrigger data-testid="budget-year-select"><SelectValue placeholder="Year" /></SelectTrigger>
                                  <SelectContent>
                                    {years.map(y => <SelectItem key={y} value={y.toString()}>{y}</SelectItem>)}
                                  </SelectContent>
                                </Select>
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name="rollover"
                          render={({ field }) => (
                            <FormItem className="flex items-center space-x-2">
                              <FormControl><input type="checkbox" checked={field.value} onChange={e => field.onChange(e.target.checked)} className="h-4 w-4 rounded border-input" disabled={isSubmitting} data-testid="budget-rollover-input" /></FormControl>
                              <FormLabel>Rollover unused</FormLabel>
                            </FormItem>
                          )}
                        />
                      </div>
                      </div>
                    <DialogFooter>
                    <Button type="submit" disabled={isSubmitting} data-testid="budget-submit-button">{isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Save'}</Button>
                    <Button type="button" variant="outline" onClick={() => { setDialogOpen(false); setEditingBudget(null); form.reset({ month, year }); }}>Cancel</Button>
                  </DialogFooter>
              </Form>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-xs font-medium text-muted-foreground">Total Budgeted</CardTitle></CardHeader>
          <CardContent><div className="money text-2xl font-semibold">{formatCurrency(totalBudgeted)}</div></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-xs font-medium text-muted-foreground">Total Spent</CardTitle></CardHeader>
          <CardContent><div className="money text-2xl font-semibold text-negative">{formatCurrency(totalSpent)}</div></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-xs font-medium text-muted-foreground">Remaining</CardTitle></CardHeader>
          <CardContent><div className={`money text-2xl font-semibold ${totalRemaining >= 0 ? 'text-positive' : 'text-negative'}`}>{formatCurrency(totalRemaining)}</div></CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>{months.find(m => m.value === month)?.label} {year} Budgets</CardTitle>
            <span className="text-sm text-muted-foreground">{filteredBudgets.length} categories</span>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : filteredBudgets.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-muted-foreground mb-4">No budgets set for this month</p>
              <Button onClick={handleNew} data-testid="create-first-budget-button"><Plus className="mr-2 h-4 w-4" />Create your first budget</Button>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredBudgets.map(budget => {
                const totalAmount = budget.totalAmount ?? budget.amount;
                const percent = totalAmount > 0 ? (budget.spent / totalAmount) * 100 : 0;
                const remaining = totalAmount - budget.spent;
                return (
                  <div key={budget.id} className="space-y-2 p-4 border rounded-lg bg-card" data-testid={`budget-card-${budget.id}`}>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-center gap-3">
                        <CategoryDot color={budget.category?.color} className="h-2.5 w-2.5" />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">{budget.category?.name || 'Unknown'}</p>
                          <p className="text-sm text-muted-foreground">
                            <span className="money text-negative">{formatCurrency(budget.spent)}</span>
                            {' / '}
                            <span className="money">{formatCurrency(totalAmount)}</span>
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 sm:justify-end sm:gap-4">
                        <div className="text-sm sm:w-32 sm:text-right">
                          <span className={cn('money', remaining >= 0 ? 'text-positive' : 'text-negative')}>
                            {formatCurrency(remaining)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          {getStatusIcon(percent)}
                          <Button variant="ghost" size="icon" onClick={() => handleEdit(budget)} disabled={isSubmitting} aria-label={`Edit budget for ${budget.category?.name ?? 'category'}`} data-testid={`edit-budget-${budget.id}`}><Edit className="h-4 w-4" /></Button>
                          <Button variant="ghost" size="icon" onClick={() => handleDelete(budget.id)} disabled={isSubmitting} aria-label={`Delete budget for ${budget.category?.name ?? 'category'}`} data-testid={`delete-budget-${budget.id}`}><Trash2 className="h-4 w-4" /></Button>
                        </div>
                      </div>
                    </div>
                    <Progress value={Math.min(percent, 100)} className="h-2" indicatorClassName={getStatusColor(percent)} data-testid={`budget-progress-${budget.id}`} />
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>{Math.round(percent)}% used</span>
                      {budget.rollover && <Badge variant="outline" className="text-xs">Rollover</Badge>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}