'use client';

import { useState, ReactNode } from 'react';
import { DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { scenarioOverrideSchema } from '@/lib/foresight/schema';
import type {
  ForesightAccount,
  ForesightGoal,
  ForesightRecurring,
  ScenarioOverride,
} from '@/lib/foresight/types';

interface Option {
  value: string;
  label: string;
}

interface OverrideEditorProps {
  accounts: ForesightAccount[];
  recurring: ForesightRecurring[];
  goals: ForesightGoal[];
  categories: Array<{ id: string; name: string }>;
  onAdd: (override: ScenarioOverride) => void;
  onCancel: () => void;
}

const overrideTypes: Option[] = [
  { value: 'oneOff', label: 'One-off income or expense' },
  { value: 'newRecurring', label: 'New recurring item' },
  { value: 'recurringOverride', label: 'Change a recurring rule' },
  { value: 'budgetOverride', label: 'Change a budget' },
  { value: 'goalContribution', label: 'Monthly goal contribution' },
  { value: 'goalOverride', label: 'Change a goal' },
];

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

export function OverrideEditor({
  accounts,
  recurring,
  goals,
  categories,
  onAdd,
  onCancel,
}: OverrideEditorProps) {
  const [type, setType] = useState('oneOff');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const set = (name: string, value: string) =>
    setFields((current) => ({ ...current, [name]: value }));

  const accountOptions = accounts.map((account) => ({
    value: account.id,
    label: `${account.name} (${account.type.toLowerCase()})`,
  }));
  const categoryOptions = categories.map((category) => ({
    value: category.id,
    label: category.name,
  }));
  const goalOptions = goals.map((goal) => ({ value: goal.id, label: goal.name }));
  const ruleOptions = recurring.map((rule) => ({ value: rule.id, label: rule.merchant }));

  const textField = (
    name: string,
    label: string,
    testId: string,
    inputType = 'text'
  ) => (
    <Field label={label}>
      <Input
        type={inputType}
        value={fields[name] ?? ''}
        onChange={(event) => set(name, event.target.value)}
        data-testid={testId}
      />
    </Field>
  );

  const selectField = (
    name: string,
    label: string,
    options: Option[],
    testId: string,
    placeholder = 'Select'
  ) => (
    <Field label={label}>
      <Select value={fields[name] || undefined} onValueChange={(value) => set(name, value)}>
        <SelectTrigger data-testid={testId}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    const id = crypto.randomUUID();
    let candidate: unknown;

    switch (type) {
      case 'oneOff':
        candidate = {
          id,
          type,
          accountId: fields.accountId,
          categoryId: fields.categoryId || null,
          merchant: fields.merchant,
          amount: Number(fields.amount),
          monthIndex: Number(fields.monthIndex ?? 0),
        };
        break;
      case 'newRecurring':
        candidate = {
          id,
          type,
          accountId: fields.accountId,
          categoryId: fields.categoryId || null,
          merchant: fields.merchant,
          amount: Number(fields.amount),
          frequency: fields.frequency,
          startMonthIndex: Number(fields.startMonthIndex ?? 0),
        };
        break;
      case 'recurringOverride':
        candidate = {
          id,
          type,
          ruleId: fields.ruleId,
          ...(fields.amount ? { amount: Number(fields.amount) } : {}),
          ...(fields.isActive ? { isActive: fields.isActive === 'true' } : {}),
        };
        break;
      case 'budgetOverride':
        candidate = {
          id,
          type,
          categoryId: fields.categoryId,
          amount: Number(fields.amount),
        };
        break;
      case 'goalContribution':
        candidate = {
          id,
          type,
          goalId: fields.goalId,
          sourceAccountId: fields.sourceAccountId,
          monthlyAmount: Number(fields.monthlyAmount),
          startMonthIndex: Number(fields.startMonthIndex ?? 0),
        };
        break;
      case 'goalOverride':
        candidate = {
          id,
          type,
          goalId: fields.goalId,
          ...(fields.targetAmount ? { targetAmount: Number(fields.targetAmount) } : {}),
          ...(fields.targetDate ? { targetDate: fields.targetDate } : {}),
        };
        break;
    }

    const parsed = scenarioOverrideSchema.safeParse(candidate);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the override values');
      return;
    }
    onAdd(parsed.data);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" data-testid="override-form">
      <DialogHeader>
        <DialogTitle>Add an assumption</DialogTitle>
      </DialogHeader>

      <Field label="Assumption type">
        <Select value={type} onValueChange={setType}>
          <SelectTrigger data-testid="override-type-select">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {overrideTypes.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      {(type === 'oneOff' || type === 'newRecurring') && (
        <>
          {textField('merchant', 'Name', 'override-merchant')}
          {selectField('accountId', 'Account', accountOptions, 'override-account')}
          <Field label="Category (optional)">
            <Select
              value={fields.categoryId || '__none__'}
              onValueChange={(value) => set('categoryId', value === '__none__' ? '' : value)}
            >
              <SelectTrigger data-testid="override-category">
                <SelectValue placeholder="Uncategorized" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">Uncategorized</SelectItem>
                {categoryOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {textField('amount', 'Signed amount', 'override-amount', 'number')}
          {type === 'oneOff'
            ? textField('monthIndex', 'Month offset (0 is next month)', 'override-month-index', 'number')
            : (
              <>
                {selectField('frequency', 'Frequency', [
                  { value: 'WEEKLY', label: 'Weekly' },
                  { value: 'MONTHLY', label: 'Monthly' },
                  { value: 'QUARTERLY', label: 'Quarterly' },
                  { value: 'YEARLY', label: 'Yearly' },
                ], 'override-frequency')}
                {textField('startMonthIndex', 'Start month offset', 'override-start-month', 'number')}
              </>
            )}
        </>
      )}

      {type === 'recurringOverride' && (
        <>
          {selectField('ruleId', 'Recurring rule', ruleOptions, 'override-rule')}
          {textField('amount', 'New signed amount (optional)', 'override-rule-amount', 'number')}
          {selectField('isActive', 'Schedule state (optional)', [
            { value: 'true', label: 'Active' },
            { value: 'false', label: 'Paused' },
          ], 'override-active', 'Leave unchanged')}
        </>
      )}

      {type === 'budgetOverride' && (
        <>
          {selectField('categoryId', 'Budget category', categoryOptions, 'override-budget-category')}
          {textField('amount', 'Monthly budget amount', 'override-budget-amount', 'number')}
        </>
      )}

      {type === 'goalContribution' && (
        <>
          {selectField('goalId', 'Goal', goalOptions, 'override-goal')}
          {selectField('sourceAccountId', 'Contribution from', accountOptions, 'override-source-account')}
          {textField('monthlyAmount', 'Monthly contribution', 'override-monthly-amount', 'number')}
          {textField('startMonthIndex', 'Start month offset', 'override-contribution-start', 'number')}
        </>
      )}

      {type === 'goalOverride' && (
        <>
          {selectField('goalId', 'Goal', goalOptions, 'override-goal')}
          {textField('targetAmount', 'New target amount (optional)', 'override-target-amount', 'number')}
          {textField('targetDate', 'New deadline (optional)', 'override-target-date', 'date')}
        </>
      )}

      {error && <p className="text-sm text-negative" role="alert">{error}</p>}

      <DialogFooter>
        <Button type="submit" data-testid="add-override-submit">Add assumption</Button>
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
      </DialogFooter>
    </form>
  );
}
