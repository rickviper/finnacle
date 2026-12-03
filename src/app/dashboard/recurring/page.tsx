'use client';

import { useState, useEffect, useCallback } from 'react';
import { useCurrency } from '@/components/currency-provider';
import { Loader2, Trash2, Zap, Calendar, DollarSign, Shield } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';

interface RecurringCandidate {
  id: string;
  merchant: string;
  categoryId: string | null;
  categoryName: string | null;
  amount: number;
  count: number;
  avgDaysBetween: number;
  lastDate: string;
  confidence: number;
  accountId: string | null;
}

interface RecurringSchedule {
  id: string;
  pattern: string;
  amount: number | null;
  frequency: string | null;
  nextDate: string | null;
  account: { id: string; name: string } | null;
  category: { id: string; name: string; color: string } | null;
  isActive: boolean;
  isRecurring: boolean;
}

export default function RecurringPage() {
  const { formatCurrency } = useCurrency();
  const [candidates, setCandidates] = useState<RecurringCandidate[]>([]);
  const [schedules, setSchedules] = useState<RecurringSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  const fetchCandidates = useCallback(async () => {
    setLoading(true);
    try {
      const [detectRes, rulesRes] = await Promise.all([
        fetch('/api/rules/detect-recurring'),
        fetch('/api/rules'),
      ]);

      if (rulesRes.ok) {
        const rulesData = await rulesRes.json();
        setSchedules(
          (rulesData.rules || []).filter(
            (r: RecurringSchedule) => r.isRecurring && r.isActive
          )
        );
      }

      if (detectRes.ok) {
        const data = await detectRes.json();
        const candidatesWithIds = (data.candidates || []).map((c: RecurringCandidate, i: number) => ({
          ...c,
          id: `${c.merchant}-${c.amount}-${i}`,
        }));
        setCandidates(candidatesWithIds);
        toast({ title: 'Scan complete', description: `Found ${candidatesWithIds.length} recurring candidates` });
      } else {
        toast({ title: 'Error', description: 'Failed to detect recurring transactions', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to detect recurring transactions', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchCandidates();
  }, [fetchCandidates]);

  const handleMarkRecurring = async (candidate: RecurringCandidate) => {
    // The API requires a category for the rule it creates.
    if (!candidate.categoryId) {
      toast({
        title: 'No category',
        description: 'Categorize the transactions for this merchant first.',
        variant: 'destructive',
      });
      return;
    }

    try {
      const res = await fetch('/api/rules/detect-recurring', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          candidateId: {
            merchant: candidate.merchant,
            categoryId: candidate.categoryId,
            pattern: candidate.merchant,
            matchType: 'CONTAINS',
            field: 'MERCHANT',
            amount: candidate.amount,
            avgDaysBetween: candidate.avgDaysBetween,
            lastDate: candidate.lastDate,
            accountId: candidate.accountId,
          },
          createRule: true,
          markTransactions: true,
          makeRecurring: true,
        }),
      });

      if (res.ok) {
        setCandidates(candidates.filter(c => c.id !== candidate.id));
        toast({
          title: 'Recurring schedule created',
          description: `"${candidate.merchant}" will be posted automatically from now on`,
        });
        fetchCandidates();
      } else {
        toast({ title: 'Error', description: 'Failed to create rule', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to create rule', variant: 'destructive' });
    }
  };

  const handleDeleteSchedule = async (schedule: RecurringSchedule) => {
    if (!confirm(`Stop the recurring schedule for "${schedule.pattern}"?`)) return;

    try {
      const res = await fetch(`/api/rules/${schedule.id}`, { method: 'DELETE' });
      if (res.ok) {
        toast({ title: 'Schedule removed' });
        fetchCandidates();
      } else {
        toast({ title: 'Error', description: 'Failed to remove schedule', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to remove schedule', variant: 'destructive' });
    }
  };

  const handleDismiss = (id: string) => {
    setCandidates(candidates.filter(c => c.id !== id));
    toast({ title: 'Dismissed' });
  };

  const getConfidenceColor = (confidence: number) => {
    if (confidence >= 90) return 'bg-pill-positive-bg text-pill-positive-ink';
    if (confidence >= 75) return 'bg-pill-warning-bg text-pill-warning-ink';
    return 'bg-pill-negative-bg text-pill-negative-ink';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">Recurring Detection</h1>
          <p className="text-sm text-muted-foreground">Automatically detect and manage recurring subscriptions</p>
        </div>
        <Button variant="outline" onClick={fetchCandidates} disabled={loading}>
          <Zap className="mr-2 h-4 w-4" />
          {loading ? 'Scanning…' : 'Scan Again'}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>How it works</CardTitle>
          <CardDescription>
            We analyze your transaction history for merchants with consistent amounts and regular intervals (monthly, quarterly).
            Candidates with high confidence can be auto-tagged as recurring or converted to categorization rules.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="p-4 border rounded-lg">
              <p className="text-sm text-muted-foreground">Total Candidates</p>
              <p className="num mt-1 text-2xl font-semibold text-foreground">{candidates.length}</p>
            </div>
            <div className="p-4 border rounded-lg">
              <p className="text-sm text-muted-foreground">High Confidence (≥90%)</p>
              <p className="num mt-1 text-2xl font-semibold text-foreground">{candidates.filter(c => c.confidence >= 90).length}</p>
            </div>
            <div className="p-4 border rounded-lg">
              <p className="text-sm text-muted-foreground">Monthly Total</p>
              <p className="money mt-1 text-2xl font-semibold text-negative">{formatCurrency(candidates.reduce((sum, c) => sum + c.amount, 0))}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Recurring Schedules</CardTitle>
            <Badge variant="outline" className="text-xs">
              {schedules.length} active
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : schedules.length === 0 ? (
            <div className="text-center py-8">
              <Calendar className="mx-auto h-12 w-12 text-muted-foreground" />
              <h3 className="mt-4 text-lg font-medium text-foreground">
                No recurring schedules yet
              </h3>
              <p className="mt-2 text-muted-foreground">
                Confirm a candidate below and it will be posted automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-3" data-testid="recurring-schedules">
              {schedules.map((schedule) => (
                <div
                  key={schedule.id}
                  className="flex items-center justify-between gap-4 p-4 border rounded-lg"
                  data-testid={`recurring-schedule-${schedule.id}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2 rounded-lg bg-secondary">
                      <Calendar className="h-5 w-5 text-muted-foreground" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-medium truncate text-foreground">{schedule.pattern}</p>
                      <p className="text-sm text-muted-foreground truncate">
                        <span className={cn('money', (schedule.amount ?? 0) >= 0 ? 'text-positive' : 'text-negative')}>{formatCurrency(schedule.amount ?? 0)}</span> •{' '}
                        {schedule.account?.name ?? 'No account'} •{' '}
                        {schedule.frequency?.toLowerCase() ?? 'monthly'}
                        {schedule.nextDate
                          ? ` • next ${format(new Date(schedule.nextDate), 'MMM d, yyyy')}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleDeleteSchedule(schedule)}
                    aria-label={`Remove recurring schedule ${schedule.pattern}`}
                    data-testid={`delete-schedule-${schedule.id}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Detected Recurring Candidates</CardTitle>
            <Badge variant="outline" className="text-xs">{candidates.length} found</Badge>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : candidates.length === 0 ? (
            <div className="text-center py-12">
              <Zap className="mx-auto h-12 w-12 text-muted-foreground" />
              <h3 className="mt-4 text-lg font-medium text-foreground">No recurring patterns found</h3>
              <p className="mt-2 text-muted-foreground">Try adding more transaction history or adjust detection sensitivity.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {candidates.map(candidate => (
                <div key={candidate.id} className="p-4 border rounded-lg hover:bg-secondary/50">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-3">
                        <div className="p-2 rounded-lg bg-secondary">
                          <DollarSign className="h-5 w-5 text-muted-foreground" />
                        </div>
                        <div>
                          <p className="font-medium text-foreground truncate">{candidate.merchant}</p>
                          <p className="text-sm text-muted-foreground">
                            {candidate.categoryName} • <span className={cn('money', candidate.amount >= 0 ? 'text-positive' : 'text-negative')}>{formatCurrency(candidate.amount)}</span> • Every ~{candidate.avgDaysBetween} days
                          </p>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2 text-xs">
                        <Badge variant="outline" className={getConfidenceColor(candidate.confidence)}>
                          <Shield className="mr-1 h-3 w-3" />
                          {candidate.confidence}% confidence
                        </Badge>
                        <Badge variant="outline">{candidate.count} occurrences</Badge>
                        <Badge variant="outline">Last: {format(new Date(candidate.lastDate), 'MMM d, yyyy')}</Badge>
                        <Badge variant="outline">~{candidate.avgDaysBetween} days</Badge>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <Button variant="outline" size="sm" onClick={() => handleMarkRecurring(candidate)}>
                        <Calendar className="mr-1.5 h-3.5 w-3.5" />
                        Mark Recurring
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => handleDismiss(candidate.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}