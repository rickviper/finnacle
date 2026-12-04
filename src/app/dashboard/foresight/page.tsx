'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Plus, RefreshCw, Trash2, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { useCurrency } from '@/components/currency-provider';
import { cn } from '@/lib/utils';
import { projectForesight } from '@/lib/foresight/engine';
import { ProjectionChart } from '@/components/foresight/ProjectionChart';
import { ExplanationPanel } from '@/components/foresight/ExplanationPanel';
import { OverrideEditor } from '@/components/foresight/OverrideEditor';
import type {
  ForesightSnapshot,
  ProjectionResult,
  ScenarioOverride,
} from '@/lib/foresight/types';

interface Scenario {
  id: string;
  name: string;
  baseAt: string;
  baseRevision: string;
  horizonMonths: number;
  overrides: ScenarioOverride[];
  snapshot: ForesightSnapshot;
}

type ScenarioSummary = Omit<Scenario, 'snapshot'>;

const overrideLabels: Record<ScenarioOverride['type'], string> = {
  oneOff: 'One-off',
  newRecurring: 'New recurring',
  recurringOverride: 'Recurring change',
  budgetOverride: 'Budget change',
  goalContribution: 'Goal contribution',
  goalOverride: 'Goal change',
};

export default function ForesightPage() {
  const { toast } = useToast();
  const { formatCurrency } = useCurrency();
  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [projection, setProjection] = useState<ProjectionResult | null>(null);
  const [name, setName] = useState('');
  const [horizonMonths, setHorizonMonths] = useState(12);
  const [overrides, setOverrides] = useState<ScenarioOverride[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [applyOpen, setApplyOpen] = useState(false);

  const loadScenarios = useCallback(async () => {
    try {
      const res = await fetch('/api/foresight/scenarios');
      if (res.ok) setScenarios((await res.json()).scenarios ?? []);
    } catch {
      toast({ title: 'Error', description: 'Failed to load scenarios', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadScenarios();
    void fetch('/api/categories')
      .then((res) => (res.ok ? res.json() : { categories: [] }))
      .then((data) => setCategories(data.categories ?? []))
      .catch(() => setCategories([]));
  }, [loadScenarios]);

  const preview = useCallback(async (id: string) => {
    const res = await fetch(`/api/foresight/scenarios/${id}/preview`, { method: 'POST' });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error ?? 'Preview failed');
    setProjection(body.result);
  }, []);

  const selectScenario = useCallback(async (id: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/foresight/scenarios/${id}`);
      if (!res.ok) throw new Error('Failed to load scenario');
      const selected = (await res.json()).scenario as Scenario;
      setScenario(selected);
      setName(selected.name);
      setHorizonMonths(selected.horizonMonths);
      setOverrides(selected.overrides);
      await preview(id);
    } catch (error) {
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'Failed to load scenario',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  }, [preview, toast]);

  const createScenario = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/foresight/scenarios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Untitled scenario', horizonMonths: 12, overrides: [] }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? 'Failed to create scenario');
      await loadScenarios();
      await selectScenario(body.scenario.id);
    } catch (error) {
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'Failed to create scenario',
        variant: 'destructive',
      });
      setBusy(false);
    }
  };

  const saveAndPreview = async () => {
    if (!scenario) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/foresight/scenarios/${scenario.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, horizonMonths, overrides }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? 'Failed to save scenario');
      setScenario(body.scenario);
      await preview(scenario.id);
      await loadScenarios();
      toast({ title: 'Projection updated' });
    } catch (error) {
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'Failed to preview scenario',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  const rebase = async () => {
    if (!scenario) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/foresight/scenarios/${scenario.id}/rebase`, { method: 'POST' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? 'Failed to rebase scenario');
      setScenario(body.scenario);
      await preview(scenario.id);
      toast({ title: 'Baseline refreshed' });
    } catch (error) {
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'Failed to rebase scenario',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  const duplicate = async () => {
    if (!scenario) return;
    setBusy(true);
    try {
      const res = await fetch('/api/foresight/scenarios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: `${name} copy`, horizonMonths, overrides }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? 'Failed to duplicate scenario');
      await loadScenarios();
      await selectScenario(body.scenario.id);
    } catch (error) {
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'Failed to duplicate scenario',
        variant: 'destructive',
      });
      setBusy(false);
    }
  };

  const applyScenario = async () => {
    if (!scenario) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/foresight/scenarios/${scenario.id}/apply`, { method: 'POST' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? 'Failed to apply scenario');
      setScenario(body.scenario);
      setOverrides(body.scenario.overrides);
      await preview(scenario.id);
      setApplyOpen(false);
      toast({
        title: 'Scenario applied',
        description: `${body.report.applied.length} plan changes applied. One-off projections were not posted.`,
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'Failed to apply scenario',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!scenario || !confirm(`Delete "${scenario.name}"? The real ledger is not affected.`)) return;
    const res = await fetch(`/api/foresight/scenarios/${scenario.id}`, { method: 'DELETE' });
    if (res.ok) {
      setScenario(null);
      setProjection(null);
      await loadScenarios();
      toast({ title: 'Scenario deleted' });
    }
  };

  const currentProjection = useMemo(() => {
    if (!scenario) return null;
    return projectForesight(scenario.snapshot, [], {
      horizonMonths: scenario.horizonMonths,
    });
  }, [scenario]);

  const lastMonth = projection?.months.at(-1);
  const currentLastMonth = currentProjection?.months.at(-1);
  const categoryName = (id: string | null | undefined) =>
    categories.find((category) => category.id === id)?.name ?? id ?? '';

  return (
    <div className="space-y-6" data-testid="foresight-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">Foresight</h1>
          <p className="text-sm text-muted-foreground">
            Test financial futures in a sandbox. Your real ledger stays untouched.
          </p>
        </div>
        <Button onClick={createScenario} disabled={busy} data-testid="new-scenario-button">
          <Plus className="mr-2 h-4 w-4" /> New Scenario
        </Button>
      </div>

      <div className="grid gap-6 xl:grid-cols-[280px_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Scenarios</CardTitle>
            <CardDescription>Saved on this device only</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Loader2 className="mx-auto h-6 w-6 animate-spin" />
            ) : scenarios.length === 0 ? (
              <p className="text-sm text-muted-foreground" data-testid="foresight-empty">
                No scenarios yet. Create one to compare your current path with a possible future.
              </p>
            ) : (
              <div className="space-y-2" data-testid="scenario-list">
                {scenarios.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => void selectScenario(item.id)}
                    className={cn(
                      'w-full rounded-md border p-3 text-left transition-colors hover:bg-secondary',
                      scenario?.id === item.id && 'border-foreground bg-secondary'
                    )}
                    data-testid={`scenario-item-${item.id}`}
                  >
                    <p className="truncate text-sm font-medium">{item.name}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {item.horizonMonths} months • {item.overrides.length} assumptions
                    </p>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="min-w-0 space-y-6">
          {!scenario || !projection || !currentProjection ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                {busy ? <Loader2 className="mx-auto h-6 w-6 animate-spin" /> : 'Select or create a scenario to begin.'}
              </CardContent>
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle>Scenario assumptions</CardTitle>
                      <CardDescription>Baseline {new Date(scenario.baseAt).toLocaleDateString()}</CardDescription>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={rebase} disabled={busy} data-testid="rebase-scenario">
                        <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Rebase
                      </Button>
                      <Button variant="outline" size="sm" onClick={duplicate} disabled={busy}>
                        <Copy className="mr-1.5 h-3.5 w-3.5" /> Duplicate
                      </Button>
                      <Button variant="ghost" size="icon" onClick={remove} aria-label="Delete scenario">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_160px]">
                    <div className="space-y-2">
                      <Label htmlFor="scenario-name">Scenario name</Label>
                      <Input
                        id="scenario-name"
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        data-testid="scenario-name-input"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="scenario-horizon">Months</Label>
                      <Input
                        id="scenario-horizon"
                        type="number"
                        min={1}
                        max={36}
                        value={horizonMonths}
                        onChange={(event) => setHorizonMonths(event.target.valueAsNumber)}
                        data-testid="scenario-horizon-input"
                      />
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-medium">Assumptions</h3>
                      <Button variant="outline" size="sm" onClick={() => setOverrideOpen(true)} data-testid="add-override-button">
                        <Plus className="mr-1.5 h-3.5 w-3.5" /> Add assumption
                      </Button>
                    </div>
                    {overrides.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No changes yet. The scenario currently follows your baseline.</p>
                    ) : (
                      <div className="space-y-2" data-testid="override-list">
                        {overrides.map((override) => (
                          <div key={override.id} className="flex items-center justify-between gap-3 rounded-md border p-3">
                            <div className="min-w-0">
                              <Badge variant="outline" className="mb-1">{overrideLabels[override.type]}</Badge>
                              <p className="truncate text-sm text-muted-foreground">
                                {'merchant' in override
                                  ? override.merchant
                                  : 'ruleId' in override
                                    ? scenario.snapshot.recurring.find((rule) => rule.id === override.ruleId)?.merchant ?? override.ruleId
                                    : 'goalId' in override
                                      ? scenario.snapshot.goals.find((goal) => goal.id === override.goalId)?.name ?? override.goalId
                                      : categoryName(override.categoryId)}
                              </p>
                            </div>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setOverrides((items) => items.filter((item) => item.id !== override.id))}
                              aria-label={`Remove ${overrideLabels[override.type]}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button onClick={saveAndPreview} disabled={busy || !name.trim()} data-testid="save-preview-button">
                      {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                      Save and preview
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => setApplyOpen(true)}
                      disabled={busy || overrides.length === 0}
                      data-testid="apply-scenario-button"
                    >
                      Apply plan
                    </Button>
                  </div>
                </CardContent>
              </Card>

              <div className="grid gap-4 md:grid-cols-3">
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-xs font-medium text-muted-foreground">Current final net worth</CardTitle></CardHeader>
                  <CardContent className="money text-2xl font-semibold">{formatCurrency(currentLastMonth?.closingNetWorth ?? 0)}</CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-xs font-medium text-muted-foreground">Scenario final net worth</CardTitle></CardHeader>
                  <CardContent className="money text-2xl font-semibold" data-testid="scenario-final-net-worth">{formatCurrency(lastMonth?.closingNetWorth ?? 0)}</CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-xs font-medium text-muted-foreground">Safe daily spending</CardTitle></CardHeader>
                  <CardContent className="money text-2xl font-semibold">{formatCurrency(projection.safeDailySpend)}</CardContent>
                </Card>
              </div>

              {projection.firstShortfall && (
                <Card className="border-pill-negative-ink/20 bg-pill-negative-bg text-pill-negative-ink" data-testid="shortfall-card">
                  <CardContent className="pt-6 text-sm">
                    First shortfall: {projection.firstShortfall.accountName} is short by{' '}
                    {formatCurrency(projection.firstShortfall.amount)} in {projection.firstShortfall.month}.
                  </CardContent>
                </Card>
              )}

              {scenario.snapshot.goals.length > 0 && (
                <Card data-testid="goal-outcomes">
                  <CardHeader><CardTitle>Goal outcomes</CardTitle></CardHeader>
                  <CardContent className="space-y-3">
                    {scenario.snapshot.goals.map((goal) => {
                      const outcome = projection.goalOutcomes[goal.id];
                      return (
                        <div key={goal.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span className="font-medium">{goal.name}</span>
                          <span className="text-muted-foreground">
                            {Math.round(outcome.progress * 100)}% • {formatCurrency(outcome.finalSaved)} of{' '}
                            {formatCurrency(outcome.target)}
                            {outcome.achievedMonth ? ` • reached ${outcome.achievedMonth}` : ''}
                          </span>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              )}

              <ExplanationPanel explanation={projection.explanations} />

              <ProjectionChart current={currentProjection} scenario={projection} />

              <Card>
                <CardHeader><CardTitle>Monthly projection</CardTitle></CardHeader>
                <CardContent className="overflow-x-auto">
                  <table className="w-full text-sm" data-testid="projection-table">
                    <thead>
                      <tr className="border-b text-left text-muted-foreground">
                        <th className="py-2 pr-4">Month</th>
                        <th className="py-2 pr-4">Current</th>
                        <th className="py-2 pr-4">Scenario</th>
                        <th className="py-2 pr-4">Income</th>
                        <th className="py-2">Expenses</th>
                      </tr>
                    </thead>
                    <tbody>
                      {projection.months.map((month, index) => (
                        <tr key={month.key} className="border-b last:border-0">
                          <td className="py-2 pr-4">{month.key}</td>
                          <td className="money py-2 pr-4">{formatCurrency(currentProjection.months[index]?.closingNetWorth ?? 0)}</td>
                          <td className="money py-2 pr-4">{formatCurrency(month.closingNetWorth)}</td>
                          <td className="money py-2 pr-4 text-positive">{formatCurrency(month.income)}</td>
                          <td className="money py-2 text-negative">{formatCurrency(month.expenses)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>

      <Dialog open={applyOpen} onOpenChange={setApplyOpen}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Apply this plan?</DialogTitle>
            <DialogDescription>
              This updates real budgets, recurring rules, goals, and contribution
              schedules. One-off projections are not posted as transactions.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2" data-testid="apply-summary">
            {overrides.map((override) => (
              <p key={override.id} className="text-sm text-muted-foreground">
                {overrideLabels[override.type]}:{' '}
                {'merchant' in override
                  ? override.merchant
                  : 'ruleId' in override
                    ? scenario?.snapshot.recurring.find((rule) => rule.id === override.ruleId)?.merchant
                    : 'goalId' in override
                      ? scenario?.snapshot.goals.find((goal) => goal.id === override.goalId)?.name
                      : categoryName(override.categoryId)}
              </p>
            ))}
          </div>
          <DialogFooter>
            <Button onClick={applyScenario} disabled={busy} data-testid="confirm-apply-button">
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Apply plan
            </Button>
            <Button variant="outline" onClick={() => setApplyOpen(false)}>Cancel</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={overrideOpen} onOpenChange={setOverrideOpen}>
        <DialogContent className="sm:max-w-[560px]">
          {scenario && (
            <OverrideEditor
              accounts={scenario.snapshot.accounts}
              recurring={scenario.snapshot.recurring}
              goals={scenario.snapshot.goals}
              categories={categories}
              onCancel={() => setOverrideOpen(false)}
              onAdd={(override) => {
                setOverrides((items) => [...items, override]);
                setOverrideOpen(false);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
