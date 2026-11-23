'use client';

import { useState, useEffect, useCallback } from 'react';
import { Plus, Edit, Trash2, Loader2, Zap, Search, ToggleLeft, ToggleRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { CategoryDot } from '@/components/category-dot';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

const ruleSchema = z
  .object({
    pattern: z.string().min(1, 'Pattern is required').max(200),
    matchType: z.enum(['CONTAINS', 'EXACT', 'REGEX']),
    field: z.enum(['MERCHANT', 'NOTES']),
    categoryId: z.string().min(1, 'Category is required'),
    priority: z.number().int().min(0).max(1000),
  })
  // A regex rule that cannot compile would be silently dead at import time,
  // so the pattern is validated the moment it is saved.
  .superRefine((data, ctx) => {
    if (data.matchType === 'REGEX') {
      try {
        new RegExp(data.pattern);
      } catch (e) {
        ctx.addIssue({
          code: 'custom',
          path: ['pattern'],
          message: `Invalid regular expression: ${e instanceof Error ? e.message : 'parse error'}`,
        });
      }
    }
  });

// The form holds the raw input values; the schema validates and normalises
// them. `z.input` is what the fields hold, `z.output` is what is submitted.
type RuleFormInput = z.input<typeof ruleSchema>;
type RuleForm = z.output<typeof ruleSchema>;

interface Rule {
  id: string;
  pattern: string;
  matchType: 'CONTAINS' | 'REGEX' | 'EXACT';
  field: 'MERCHANT' | 'NOTES';
  categoryId: string;
  category: { id: string; name: string; color: string } | null;
  priority: number;
  isActive: boolean;
  createdAt: string;
}

interface Category {
  id: string;
  name: string;
  color: string;
}

const MATCH_TYPES = [
  { value: 'CONTAINS', label: 'Contains' },
  { value: 'EXACT', label: 'Exactly matches' },
  { value: 'REGEX', label: 'Regular expression' },
] as const;

const FIELDS = [
  { value: 'MERCHANT', label: 'Merchant' },
  { value: 'NOTES', label: 'Notes' },
] as const;

export default function RulesPage() {
  const [rules, setRules] = useState<Rule[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<Rule | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();

  const form = useForm<RuleFormInput, unknown, RuleForm>({
    resolver: zodResolver(ruleSchema),
    defaultValues: {
      pattern: '',
      matchType: 'CONTAINS',
      field: 'MERCHANT',
      categoryId: '',
      priority: 0,
    },
  });

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [rulesRes, categoriesRes] = await Promise.all([
        fetch('/api/rules'),
        fetch('/api/categories'),
      ]);

      if (rulesRes.ok) {
        const data = await rulesRes.json();
        setRules(data.rules || []);
      }
      if (categoriesRes.ok) {
        const data = await categoriesRes.json();
        setCategories(data.categories || []);
      }
    } catch (error) {
      console.error('Failed to fetch rules:', error);
      toast({ title: 'Error', description: 'Failed to load rules', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const openCreate = () => {
    setEditingRule(null);
    form.reset({
      pattern: '',
      matchType: 'CONTAINS',
      field: 'MERCHANT',
      categoryId: categories[0]?.id ?? '',
      priority: 0,
    });
    setDialogOpen(true);
  };

  const openEdit = (rule: Rule) => {
    setEditingRule(rule);
    form.reset({
      pattern: rule.pattern,
      matchType: rule.matchType,
      field: rule.field,
      categoryId: rule.categoryId,
      priority: rule.priority,
    });
    setDialogOpen(true);
  };

  const handleSubmit = async (data: RuleForm) => {
    setIsSubmitting(true);

    try {
      const res = await fetch(
        editingRule ? `/api/rules/${editingRule.id}` : '/api/rules',
        {
          method: editingRule ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        }
      );

      if (res.ok) {
        toast({
          title: editingRule ? 'Rule updated' : 'Rule created',
        });
        setDialogOpen(false);
        fetchData();
      } else {
        const err = await res.json();
        toast({
          title: 'Error',
          description: err.error || 'Failed to save rule',
          variant: 'destructive',
        });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to save rule', variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggle = async (rule: Rule) => {
    try {
      const res = await fetch(`/api/rules/${rule.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !rule.isActive }),
      });

      if (res.ok) {
        fetchData();
      } else {
        toast({ title: 'Error', description: 'Failed to update rule', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to update rule', variant: 'destructive' });
    }
  };

  const handleDelete = async (rule: Rule) => {
    if (!confirm(`Delete the rule for "${rule.pattern}"?`)) return;

    try {
      const res = await fetch(`/api/rules/${rule.id}`, { method: 'DELETE' });
      if (res.ok) {
        toast({ title: 'Rule deleted' });
        fetchData();
      } else {
        toast({ title: 'Error', description: 'Failed to delete rule', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to delete rule', variant: 'destructive' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Categorization Rules
          </h1>
          <p className="text-sm text-muted-foreground">
            Automatically categorize transactions when they are created or imported
          </p>
        </div>
        <Button onClick={openCreate} disabled={categories.length === 0}>
          <Plus className="mr-2 h-4 w-4" />
          New Rule
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>How rules work</CardTitle>
          <CardDescription>
            Rules are checked from highest priority to lowest. The first rule that
            matches sets the category. Rules also apply to CSV imports.
          </CardDescription>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Your Rules</CardTitle>
            <Badge variant="outline">{rules.length} rules</Badge>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : rules.length === 0 ? (
            <div className="text-center py-12">
              <Zap className="mx-auto h-12 w-12 text-muted-foreground" />
              <h3 className="mt-4 text-lg font-medium text-foreground">
                No rules yet
              </h3>
              <p className="mt-2 text-muted-foreground">
                Create a rule to categorize transactions automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {rules.map((rule) => (
                <div
                  key={rule.id}
                  className="flex items-center justify-between gap-4 p-4 border rounded-lg hover:bg-secondary/50"
                  data-testid={`rule-row-${rule.id}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CategoryDot color={rule.category?.color} className="h-3 w-3" />
                    <div className="min-w-0">
                      <p className="font-medium truncate">
                        <span className="font-mono text-sm">{rule.pattern}</span>
                        <span className="text-muted-foreground">
                          {' '}
                          {rule.matchType === 'CONTAINS'
                            ? 'contains'
                            : rule.matchType === 'EXACT'
                              ? 'matches exactly'
                              : 'matches regex'}{' '}
                          {rule.field === 'MERCHANT' ? 'merchant' : 'notes'}
                        </span>
                      </p>
                      <p className="text-sm text-muted-foreground truncate">
                        → {rule.category?.name ?? 'Unknown category'} • Priority{' '}
                        {rule.priority}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Badge
                      variant={rule.isActive ? 'default' : 'outline'}
                      className="mr-2 text-xs"
                    >
                      {rule.isActive ? 'Active' : 'Paused'}
                    </Badge>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleToggle(rule)}
                      aria-label={rule.isActive ? 'Pause rule' : 'Activate rule'}
                      data-testid={`toggle-rule-${rule.id}`}
                    >
                      {rule.isActive ? (
                        <ToggleRight className="h-4 w-4 text-positive" />
                      ) : (
                        <ToggleLeft className="h-4 w-4 text-muted-foreground" />
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => openEdit(rule)}
                      aria-label={`Edit rule ${rule.pattern}`}
                      data-testid={`edit-rule-${rule.id}`}
                    >
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDelete(rule)}
                      aria-label={`Delete rule ${rule.pattern}`}
                      data-testid={`delete-rule-${rule.id}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogTrigger asChild>
          <span className="hidden" />
        </DialogTrigger>
        <DialogContent className="sm:max-w-[500px]" data-testid="rule-dialog">
          <Form form={form} onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4" data-testid="rule-form">
            <DialogHeader>
              <DialogTitle>
                {editingRule ? 'Edit Rule' : 'New Rule'}
              </DialogTitle>
            </DialogHeader>

            <FormField
              control={form.control}
              name="pattern"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Pattern</FormLabel>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground h-4 w-4" />
                    <FormControl>
                      <Input
                        id="pattern"
                        placeholder="WHOLE FOODS"
                        className="pl-9"
                        disabled={isSubmitting}
                        data-testid="rule-pattern-input"
                        {...field}
                      />
                    </FormControl>
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="matchType"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Match type</FormLabel>
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                      disabled={isSubmitting}
                    >
                      <FormControl>
                        <SelectTrigger data-testid="rule-match-type-select">
                          <SelectValue placeholder="Match type" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {MATCH_TYPES.map((m) => (
                          <SelectItem key={m.value} value={m.value}>
                            {m.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="field"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Field</FormLabel>
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                      disabled={isSubmitting}
                    >
                      <FormControl>
                        <SelectTrigger data-testid="rule-field-select">
                          <SelectValue placeholder="Field" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {FIELDS.map((f) => (
                          <SelectItem key={f.value} value={f.value}>
                            {f.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="categoryId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Category</FormLabel>
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                    disabled={isSubmitting}
                  >
                    <FormControl>
                      <SelectTrigger data-testid="rule-category-select">
                        <SelectValue placeholder="Category" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {categories.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="priority"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Priority</FormLabel>
                  <FormControl>
                    <Input
                      id="priority"
                      type="number"
                      step="1"
                      disabled={isSubmitting}
                      data-testid="rule-priority-input"
                      {...field}
                      onChange={(e) => field.onChange(e.target.valueAsNumber)}
                    />
                  </FormControl>
                  <p className="text-xs text-muted-foreground">
                    Higher priority rules are checked first.
                  </p>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button type="submit" disabled={isSubmitting} data-testid="rule-submit-button">
                {isSubmitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Saving…
                  </>
                ) : (
                  'Save Rule'
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Cancel
              </Button>
            </DialogFooter>
          </Form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
