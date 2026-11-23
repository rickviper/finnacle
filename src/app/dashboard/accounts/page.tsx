'use client';

import { useState, useEffect, useCallback } from 'react';
import { Plus, Edit, Trash2, Loader2, CreditCard, Building2, Wallet, PiggyBank, Landmark, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from '@/components/ui/form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { useToast } from '@/hooks/use-toast';
import { useCurrency } from '@/components/currency-provider';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { cn } from '@/lib/utils';

const accountSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  type: z.enum(['CHECKING', 'SAVINGS', 'CREDIT', 'INVESTMENT', 'LOAN', 'OTHER']),
  balance: z.number().default(0),
});

// The form holds the raw input values; the schema validates and normalises
// them. `z.input` is what the fields hold, `z.output` is what is submitted.
type AccountFormInput = z.input<typeof accountSchema>;
type AccountForm = z.output<typeof accountSchema>;

interface Account {
  id: string;
  name: string;
  type: string;
  balance: number;
  currency: string;
  _count: { transactions: number };
}

const typeIcons = {
  CHECKING: Building2,
  SAVINGS: PiggyBank,
  CREDIT: CreditCard,
  INVESTMENT: Landmark,
  LOAN: FileText,
  OTHER: Wallet,
};

const typeColors = {
  CHECKING: 'bg-secondary text-secondary-foreground',
  SAVINGS: 'bg-secondary text-secondary-foreground',
  CREDIT: 'bg-secondary text-secondary-foreground',
  INVESTMENT: 'bg-secondary text-secondary-foreground',
  LOAN: 'bg-secondary text-secondary-foreground',
  OTHER: 'bg-secondary text-secondary-foreground',
};

export default function AccountsPage() {
  const { currency, formatCurrency } = useCurrency();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();

  const fetchAccounts = useCallback(async () => {
    try {
      const res = await fetch('/api/accounts');
      if (res.ok) {
        const data = await res.json();
        setAccounts(data.accounts || []);
      }
    } catch (error) {
      console.error('Failed to fetch accounts:', error);
      toast({ title: 'Error', description: 'Failed to load accounts', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  const form = useForm<AccountFormInput, unknown, AccountForm>({
    resolver: zodResolver(accountSchema),
    defaultValues: {
      name: '',
      type: 'CHECKING',
      balance: 0,
    },
  });

  const handleSubmit = async (data: AccountForm) => {
    setIsSubmitting(true);
    try {
      const url = editingAccount ? `/api/accounts/${editingAccount.id}` : '/api/accounts';
      const method = editingAccount ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });

      if (res.ok) {
        toast({ title: editingAccount ? 'Account updated' : 'Account created' });
        setDialogOpen(false);
        setEditingAccount(null);
        form.reset({ type: 'CHECKING', balance: 0 });
        fetchAccounts();
      } else {
        const err = await res.json();
        toast({ title: 'Error', description: err.error || 'Failed to save account', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to save account', variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEdit = (account: Account) => {
    setEditingAccount(account);
    form.reset({
      name: account.name,
      type: account.type as AccountForm['type'],
      balance: account.balance,
    });
    setDialogOpen(true);
  };

  const handleDelete = async (id: string, name: string) => {
    // Matches the API: an account with transactions cannot be deleted, so
    // the confirmation must not promise otherwise.
    if (!confirm(`Delete "${name}"?`)) return;

    try {
      const res = await fetch(`/api/accounts/${id}`, { method: 'DELETE' });
      if (res.ok) {
        toast({ title: 'Account deleted' });
        fetchAccounts();
      } else {
        const err = await res.json();
        toast({ title: 'Error', description: err.error || 'Failed to delete account', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to delete account', variant: 'destructive' });
    }
  };

  const handleNew = () => {
    setEditingAccount(null);
    form.reset({ type: 'CHECKING', balance: 0 });
    setDialogOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">Accounts</h1>
          <p className="text-sm text-muted-foreground">Manage your linked financial accounts</p>
        </div>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button onClick={handleNew} data-testid="add-account-button">
              <Plus className="mr-2 h-4 w-4" />
              Add Account
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[500px]">
            <Form form={form} onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
                <DialogHeader>
                  <DialogTitle>{editingAccount ? 'Edit Account' : 'Add Account'}</DialogTitle>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                  <FormField
                    control={form.control}
                    name="name"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Account Name</FormLabel>
                        <FormControl><Input placeholder="Chase Checking" {...field} disabled={isSubmitting} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="type"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Account Type</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value || undefined} disabled={isSubmitting}>
                          <FormControl>
                            <SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {Object.entries(typeIcons).map(([type, IconComp]) => (
                              <SelectItem key={type} value={type}>
                                <span className="flex items-center gap-2">
                                  <IconComp className="h-4 w-4" />
                                  {type.charAt(0) + type.slice(1).toLowerCase()}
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
                      name="balance"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Current Balance</FormLabel>
                          <FormControl><Input type="number" step="0.01" placeholder="0.00" {...field} onChange={(e) => field.onChange(e.target.valueAsNumber)} disabled={isSubmitting} /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <div className="flex flex-col justify-end">
                      <p className="text-sm font-medium">Currency</p>
                      <p className="mt-2 text-sm text-muted-foreground">
                        {currency} (your ledger currency)
                      </p>
                    </div>
                  </div>
                </div>
                <DialogFooter>
                  <Button type="submit" disabled={isSubmitting}>{isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Save'}</Button>
                  <Button type="button" variant="outline" onClick={() => { setDialogOpen(false); setEditingAccount(null); form.reset({ type: 'CHECKING', balance: 0 }); }}>Cancel</Button>
                </DialogFooter>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i}>
              <CardHeader className="pb-2">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-muted" />
                  <div>
                    <div className="h-4 w-32 bg-muted rounded" />
                    <div className="h-3 w-20 bg-muted rounded mt-1" />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 pb-4">
                <div className="h-8 w-40 bg-muted rounded" />
                <div className="h-3 w-24 bg-muted rounded" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : accounts.length === 0 ? (
        <Card className="text-center py-12">
          <CardContent>
            <Wallet className="mx-auto h-12 w-12 text-muted-foreground" />
            <h3 className="mt-4 text-lg font-medium text-foreground">No accounts yet</h3>
            <p className="mt-2 text-muted-foreground">Add your first account to start tracking your finances.</p>
            <Button onClick={handleNew} className="mt-4">
              <Plus className="mr-2 h-4 w-4" />
              Add Account
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {accounts.map(account => {
            const IconComp = typeIcons[account.type as keyof typeof typeIcons] || Wallet;
            const typeColor = typeColors[account.type as keyof typeof typeColors];
            return (
              <Card key={account.id} className="relative">
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className={cn('rounded-lg p-2', typeColor)}>
                        <IconComp className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="font-semibold text-foreground">{account.name}</p>
                        <Badge variant="outline" className={typeColor}>{account.type.charAt(0) + account.type.slice(1).toLowerCase()}</Badge>
                      </div>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 pb-4">
                  <div className={cn('money text-2xl font-semibold', account.balance > 0 ? 'text-positive' : account.balance < 0 ? 'text-negative' : 'text-muted-foreground')}>
                    {account.balance >= 0 ? '' : '-'}{formatCurrency(Math.abs(account.balance), account.currency)}
                  </div>
                  <div className="flex items-center justify-between text-sm text-muted-foreground">
                    <span>{account._count.transactions} {account._count.transactions === 1 ? 'transaction' : 'transactions'}</span>
                  </div>
                  <Separator />
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" className="flex-1" onClick={() => handleEdit(account)} disabled={isSubmitting}>
                      <Edit className="mr-1.5 h-3.5 w-3.5" />
                      Edit
                    </Button>
                    {account._count.transactions > 0 ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        disabled
                        title={`This account has ${account._count.transactions} transaction${account._count.transactions === 1 ? '' : 's'} and cannot be deleted. Delete its transactions first.`}
                        data-testid={`delete-account-disabled-${account.id}`}
                      >
                        <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                        Delete
                      </Button>
                    ) : (
                      <Button variant="outline" size="sm" className="flex-1" onClick={() => handleDelete(account.id, account.name)} disabled={isSubmitting}>
                        <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                        Delete
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

    </div>
  );
}

