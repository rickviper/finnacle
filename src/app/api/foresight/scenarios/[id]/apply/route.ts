import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { withUserWriteLock } from '@/lib/write-lock';
import { buildForesightSnapshot } from '@/lib/foresight/snapshot';
import { findOverrideIssues, findScenario, presentScenario } from '@/lib/foresight/store';
import type { ScenarioOverride } from '@/lib/foresight/types';

function firstOccurrence(baseAt: string, monthIndex: number): Date {
  const base = new Date(baseAt);
  return new Date(base.getFullYear(), base.getMonth() + 1 + monthIndex, 1);
}

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const scenario = await findScenario(session.user.id, id);
    if (!scenario) {
      return NextResponse.json({ error: 'Scenario not found' }, { status: 404 });
    }

    return withUserWriteLock(session.user.id, async () => {
      const current = await buildForesightSnapshot(session.user.id);
      if (current.baseRevision !== scenario.baseRevision) {
        return NextResponse.json(
          {
            error: 'The ledger changed after this scenario was created. Rebase before applying.',
            requiresRebase: true,
          },
          { status: 409 }
        );
      }

      const overrides = JSON.parse(scenario.overrides) as ScenarioOverride[];
      const issues = await findOverrideIssues(session.user.id, overrides);
      if (issues.length > 0) {
        return NextResponse.json(
          { error: 'Scenario contains invalid references', issues },
          { status: 400 }
        );
      }

      const appliedOverrides = JSON.parse(scenario.appliedOverrides) as Record<string, string>;
      const applied: Array<{ overrideId: string; recordId: string }> = [];
      const skipped: Array<{ overrideId: string; reason: string }> = [];

      const updated = await prisma.$transaction(async (tx) => {
        for (const override of overrides) {
          switch (override.type) {
            case 'oneOff':
              skipped.push({
                overrideId: override.id,
                reason: 'One-off projections are not posted automatically',
              });
              break;

            case 'newRecurring': {
              const categoryId =
                override.categoryId ??
                (await tx.category.findFirst({
                  where: { userId: session.user.id, name: 'Other' },
                  select: { id: true },
                }))?.id;
              if (!categoryId) throw new Error('No category is available for the recurring rule');

              const startDate = firstOccurrence(current.baseAt, override.startMonthIndex);
              const existingId = appliedOverrides[override.id];
              const existing = existingId
                ? await tx.categorizationRule.findFirst({
                    where: { id: existingId, userId: session.user.id },
                  })
                : null;
              const data = {
                pattern: override.merchant,
                matchType: 'CONTAINS',
                field: 'MERCHANT',
                categoryId,
                priority: 10,
                isActive: true,
                isRecurring: true,
                frequency: override.frequency,
                amount: override.amount,
                accountId: override.accountId,
              };
              const rule = existing
                ? await tx.categorizationRule.update({
                    where: { id: existing.id },
                    data,
                  })
                : await tx.categorizationRule.create({
                    data: {
                      ...data,
                      userId: session.user.id,
                      startDate,
                      nextDate: startDate,
                    },
                  });
              appliedOverrides[override.id] = rule.id;
              applied.push({ overrideId: override.id, recordId: rule.id });
              break;
            }

            case 'recurringOverride': {
              const rule = await tx.categorizationRule.findFirst({
                where: { id: override.ruleId, userId: session.user.id },
              });
              if (!rule) throw new Error('Recurring rule not found during apply');
              const updatedRule = await tx.categorizationRule.update({
                where: { id: rule.id },
                data: {
                  amount: override.amount,
                  isActive: override.isActive,
                },
              });
              appliedOverrides[override.id] = updatedRule.id;
              applied.push({ overrideId: override.id, recordId: updatedRule.id });
              break;
            }

            case 'budgetOverride': {
              const base = new Date(current.baseAt);
              const month = base.getMonth() + 1;
              const year = base.getFullYear();
              const existingId = appliedOverrides[override.id];
              const existing = existingId
                ? await tx.budget.findFirst({ where: { id: existingId, userId: session.user.id } })
                : await tx.budget.findUnique({
                    where: {
                      userId_categoryId_month_year: {
                        userId: session.user.id,
                        categoryId: override.categoryId,
                        month,
                        year,
                      },
                    },
                  });
              const budget = existing
                ? await tx.budget.update({
                    where: { id: existing.id },
                    data: { amount: override.amount },
                  })
                : await (async () => {
                    const monthStart = new Date(year, month - 1, 1);
                    const nextMonth = new Date(year, month, 1);
                    const spent = await tx.transaction.aggregate({
                      where: {
                        userId: session.user.id,
                        categoryId: override.categoryId,
                        date: { gte: monthStart, lt: nextMonth },
                        amount: { lt: 0 },
                        pending: false,
                        isAdjustment: false,
                        transferId: null,
                      },
                      _sum: { amount: true },
                    });
                    return tx.budget.create({
                      data: {
                        userId: session.user.id,
                        categoryId: override.categoryId,
                        amount: override.amount,
                        month,
                        year,
                        spent: Math.abs(spent._sum.amount ?? 0),
                        rollover: false,
                      },
                    });
                  })();
              appliedOverrides[override.id] = budget.id;
              applied.push({ overrideId: override.id, recordId: budget.id });
              break;
            }

            case 'goalContribution': {
              const goal = await tx.goal.findFirst({
                where: { id: override.goalId, userId: session.user.id },
                select: { id: true },
              });
              if (!goal) throw new Error('Goal not found during apply');
              const existingId = appliedOverrides[override.id];
              const existing = existingId
                ? await tx.foresightContribution.findFirst({
                    where: { id: existingId, userId: session.user.id },
                  })
                : await tx.foresightContribution.findUnique({
                    where: { userId_goalId: { userId: session.user.id, goalId: override.goalId } },
                  });
              const contribution = existing
                ? await tx.foresightContribution.update({
                    where: { id: existing.id },
                    data: {
                      sourceAccountId: override.sourceAccountId,
                      monthlyAmount: override.monthlyAmount,
                      isActive: true,
                    },
                  })
                : await tx.foresightContribution.create({
                    data: {
                      userId: session.user.id,
                      goalId: override.goalId,
                      sourceAccountId: override.sourceAccountId,
                      monthlyAmount: override.monthlyAmount,
                      nextDate: firstOccurrence(current.baseAt, override.startMonthIndex),
                    },
                  });
              appliedOverrides[override.id] = contribution.id;
              applied.push({ overrideId: override.id, recordId: contribution.id });
              break;
            }

            case 'goalOverride': {
              const goal = await tx.goal.update({
                where: { id: override.goalId },
                data: {
                  targetAmount: override.targetAmount,
                  targetDate:
                    override.targetDate === undefined
                      ? undefined
                      : override.targetDate
                        ? new Date(`${override.targetDate}T00:00:00`)
                        : null,
                },
              });
              appliedOverrides[override.id] = goal.id;
              applied.push({ overrideId: override.id, recordId: goal.id });
              break;
            }
          }
        }

        // Applied assumptions become real plans. Clear them from the sandbox so
        // the refreshed baseline and the overrides cannot count them twice.
        const snapshot = await buildForesightSnapshot(session.user.id, new Date(), tx);
        return tx.foresightScenario.update({
          where: { id: scenario.id },
          data: {
            overrides: '[]',
            appliedOverrides: JSON.stringify(appliedOverrides),
            baseAt: new Date(snapshot.baseAt),
            baseRevision: snapshot.baseRevision,
            baselineSnapshot: JSON.stringify(snapshot),
          },
        });
      });

      return NextResponse.json({
        scenario: presentScenario(updated, true),
        report: { applied, skipped },
      });
    });
  } catch (error) {
    console.error('POST /api/foresight/scenarios/[id]/apply error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
