'use client';

import { useState, useEffect, useCallback } from 'react';
import { Plus, Edit, Trash2, Loader2, Target, CheckCircle2 } from 'lucide-react';
import { format } from 'date-fns';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from '@/components/ui/form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Progress } from '@/components/ui/progress';
import { useToast } from '@/hooks/use-toast';
import { useCurrency } from '@/components/currency-provider';
import { goalSchema } from '@/lib/goal-schema';

type GoalFormInput = z.input<typeof goalSchema>;
type GoalForm = z.output<typeof goalSchema>;

interface Goal {
  id: string;
  name: string;
  targetAmount: number;
  targetDate: string | null;
  notes: string | null;
  saved: number;
  remaining: number;
  progress: number;
  achieved: boolean;
  monthlyNeeded: number | null;
  account: { id: string; name: string };
}

interface AccountOption {
  id: string;
  name: string;
  balance: number;
}

export default function GoalsPage() {
  const { formatCurrency } = useCurrency();
  const { toast } = useToast();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      const [goalsRes, accountsRes] = await Promise.all([
        fetch('/api/goals'),
        fetch('/api/accounts'),
      ]);
      if (goalsRes.ok) {
        const data = await goalsRes.json();
        setGoals(data.goals || []);
      }
      if (accountsRes.ok) {
        const data = await accountsRes.json();
        setAccounts(data.accounts || []);
      }
    } catch (error) {
      console.error('Failed to fetch goals:', error);
      toast({ title: 'Error', description: 'Failed to load goals', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const form = useForm<GoalFormInput, unknown, GoalForm>({
    resolver: zodResolver(goalSchema),
    defaultValues: {
      name: '',
      targetAmount: 0,
      accountId: '',
      targetDate: '',
    },
  });

  const handleSubmit = async (data: GoalForm) => {
    setIsSubmitting(true);
    try {
      const url = editingGoal ? `/api/goals/${editingGoal.id}` : '/api/goals';
      const method = editingGoal ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: data.name,
          targetAmount: data.targetAmount,
          accountId: data.accountId,
          targetDate: data.targetDate ? data.targetDate : null,
        }),
      });

      if (res.ok) {
        toast({ title: editingGoal ? 'Goal updated' : 'Goal created' });
        setDialogOpen(false);
        setEditingGoal(null);
        form.reset({ name: '', targetAmount: 0, accountId: '', targetDate: '' });
        fetchData();
      } else {
        const err = await res.json();
        toast({
          title: 'Error',
          description: err.error || 'Failed to save goal',
          variant: 'destructive',
        });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to save goal', variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEdit = (goal: Goal) => {
    setEditingGoal(goal);
    form.reset({
      name: goal.name,
      targetAmount: goal.targetAmount,
      accountId: goal.account.id,
      targetDate: goal.targetDate ? goal.targetDate.slice(0, 10) : '',
    });
    setDialogOpen(true);
  };

  const handleDelete = async (goal: Goal) => {
    if (!confirm(`Delete the goal "${goal.name}"? The funding account is not touched.`)) return;

    try {
      const res = await fetch(`/api/goals/${goal.id}`, { method: 'DELETE' });
      if (res.ok) {
        toast({ title: 'Goal deleted' });
        fetchData();
      } else {
        const err = await res.json();
        toast({
          title: 'Error',
          description: err.error || 'Failed to delete goal',
          variant: 'destructive',
        });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to delete goal', variant: 'destructive' });
    }
  };

  const openNew = () => {
    setEditingGoal(null);
    form.reset({ name: '', targetAmount: 0, accountId: '', targetDate: '' });
    setDialogOpen(true);
  };

  const totalTarget = goals.reduce((sum, g) => sum + g.targetAmount, 0);
  const totalSaved = goals.reduce((sum, g) => sum + g.saved, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">Goals</h1>
          <p className="text-sm text-muted-foreground">
            Savings targets funded by an account. Progress is the balance, so it always matches the ledger.
          </p>
        </div>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button onClick={openNew} data-testid="add-goal-button" disabled={accounts.length === 0}>
              <Plus className="mr-2 h-4 w-4" />
              Add Goal
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[500px]">
            <Form form={form} onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
              <DialogHeader>
                <DialogTitle>{editingGoal ? 'Edit Goal' : 'New Goal'}</DialogTitle>
              </DialogHeader>
              <div className="grid gap-4 py-4">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Goal Name</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Emergency fund"
                          {...field}
                          disabled={isSubmitting}
                          data-testid="goal-name"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="targetAmount"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Target Amount</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            step="0.01"
                            placeholder="100000"
                            {...field}
                            onChange={(e) => field.onChange(e.target.valueAsNumber)}
                            disabled={isSubmitting}
                            data-testid="goal-target"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="targetDate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Deadline (optional)</FormLabel>
                        <FormControl>
                          <Input
                            type="date"
                            {...field}
                            value={field.value ?? ''}
                            disabled={isSubmitting}
                            data-testid="goal-target-date"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                <FormField
                  control={form.control}
                  name="accountId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Funding Account</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value || undefined}
                        disabled={isSubmitting || accounts.length === 0}
                      >
                        <FormControl>
                          <SelectTrigger data-testid="goal-account">
                            <SelectValue placeholder="Select an account" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {accounts.map((account) => (
                            <SelectItem key={account.id} value={account.id}>
                              {account.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <DialogFooter>
                <Button type="submit" disabled={isSubmitting} data-testid="goal-submit">
                  {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Save Goal'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setDialogOpen(false);
                    setEditingGoal(null);
                    form.reset({ name: '', targetAmount: 0, accountId: '', targetDate: '' });
                  }}
                >
                  Cancel
                </Button>
              </DialogFooter>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2].map((i) => (
            <Card key={i}>
              <CardContent className="space-y-4 pt-6">
                <div className="h-4 w-40 rounded bg-muted" />
                <div className="h-2 w-full rounded bg-muted" />
                <div className="h-3 w-28 rounded bg-muted" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : accounts.length === 0 ? (
        <Card className="py-12 text-center">
          <CardContent>
            <Target className="mx-auto h-12 w-12 text-muted-foreground" />
            <h3 className="mt-4 text-lg font-medium text-foreground">Add an account first</h3>
            <p className="mt-2 text-muted-foreground">
              A goal is funded by an account, so its progress always comes from real money.
            </p>
            <Button className="mt-4" asChild>
              <a href="/dashboard/accounts">Go to Accounts</a>
            </Button>
          </CardContent>
        </Card>
      ) : goals.length === 0 ? (
        <Card className="py-12 text-center" data-testid="goals-empty">
          <CardContent>
            <Target className="mx-auto h-12 w-12 text-muted-foreground" />
            <h3 className="mt-4 text-lg font-medium text-foreground">No goals yet</h3>
            <p className="mt-2 text-muted-foreground">
              Name a target and point it at a savings account. The balance does the rest.
            </p>
            <Button onClick={openNew} className="mt-4">
              <Plus className="mr-2 h-4 w-4" />
              Add Goal
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardContent className="flex flex-wrap items-baseline justify-between gap-3 pt-6">
              <p className="text-sm text-muted-foreground">
                {goals.length} {goals.length === 1 ? 'goal' : 'goals'} tracked
              </p>
              <p className="text-sm text-muted-foreground">
                <span className="money text-positive">{formatCurrency(totalSaved)}</span> saved of{' '}
                <span className="money text-foreground">{formatCurrency(totalTarget)}</span>
              </p>
            </CardContent>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            {goals.map((goal) => {
              const percent = Math.round(goal.progress * 100);
              return (
                <Card key={goal.id} data-testid={`goal-card-${goal.id}`}>
                  <CardContent className="space-y-4 pt-6">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="font-semibold text-foreground">{goal.name}</h2>
                          {goal.achieved && (
                            <Badge variant="outline" className="gap-1">
                              <CheckCircle2 className="h-3 w-3" />
                              Reached
                            </Badge>
                          )}
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">
                          Funded by {goal.account.name}
                        </p>
                      </div>
                      <span
                        className="money text-sm text-muted-foreground"
                        data-testid={`goal-percent-${goal.id}`}
                      >
                        {percent}%
                      </span>
                    </div>

                    <Progress
                      value={Math.min(percent, 100)}
                      className="h-2"
                      indicatorClassName={goal.achieved ? 'bg-positive' : 'bg-foreground'}
                      data-testid={`goal-progress-${goal.id}`}
                    />

                    <div className="flex items-baseline justify-between text-sm">
                      <span className="money text-positive">{formatCurrency(goal.saved)}</span>
                      <span className="money text-muted-foreground">
                        of {formatCurrency(goal.targetAmount)}
                      </span>
                    </div>

                    <p className="text-sm text-muted-foreground">
                      {goal.achieved
                        ? 'Target reached.'
                        : goal.targetDate
                          ? goal.monthlyNeeded
                            ? `About ${formatCurrency(goal.monthlyNeeded)} a month to reach it by ${format(new Date(goal.targetDate), 'MMM d, yyyy')}.`
                            : `Deadline passed with ${formatCurrency(goal.remaining)} still to go.`
                          : `${formatCurrency(goal.remaining)} to go.`}
                    </p>

                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        onClick={() => handleEdit(goal)}
                        disabled={isSubmitting}
                        data-testid={`goal-edit-${goal.id}`}
                      >
                        <Edit className="mr-1.5 h-3.5 w-3.5" />
                        Edit
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        onClick={() => handleDelete(goal)}
                        data-testid={`goal-delete-${goal.id}`}
                      >
                        <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                        Delete
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
