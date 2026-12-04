import { prisma } from '@/lib/prisma';
import type { ScenarioOverride } from './types';

export interface ScenarioRecord {
  id: string;
  userId: string;
  name: string;
  baseAt: Date;
  baseRevision: string;
  baselineSnapshot: string;
  overrides: string;
  appliedOverrides: string;
  horizonMonths: number;
  engineVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface OverrideIssue {
  overrideId: string;
  referenceId: string;
  reason: string;
}

export function presentScenario(record: ScenarioRecord, includeSnapshot = false) {
  return {
    id: record.id,
    name: record.name,
    baseAt: record.baseAt.toISOString(),
    baseRevision: record.baseRevision,
    horizonMonths: record.horizonMonths,
    engineVersion: record.engineVersion,
    overrides: JSON.parse(record.overrides) as ScenarioOverride[],
    appliedOverrides: JSON.parse(record.appliedOverrides) as Record<string, string>,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    ...(includeSnapshot ? { snapshot: JSON.parse(record.baselineSnapshot) } : {}),
  };
}

export async function findScenario(userId: string, id: string) {
  return prisma.foresightScenario.findFirst({
    where: { id, userId },
  }) as Promise<ScenarioRecord | null>;
}

/** Return every missing or invalid reference instead of applying it silently. */
export async function findOverrideIssues(
  userId: string,
  overrides: ScenarioOverride[]
): Promise<OverrideIssue[]> {
  const accountIds = new Set<string>();
  const categoryIds = new Set<string>();
  const ruleIds = new Set<string>();
  const goalIds = new Set<string>();

  for (const override of overrides) {
    switch (override.type) {
      case 'oneOff':
      case 'newRecurring':
        accountIds.add(override.accountId);
        if (override.categoryId) categoryIds.add(override.categoryId);
        break;
      case 'recurringOverride':
        ruleIds.add(override.ruleId);
        break;
      case 'budgetOverride':
        categoryIds.add(override.categoryId);
        break;
      case 'goalContribution':
        accountIds.add(override.sourceAccountId);
        goalIds.add(override.goalId);
        break;
      case 'goalOverride':
        goalIds.add(override.goalId);
        break;
    }
  }

  const [accounts, categories, rules, goals] = await Promise.all([
    prisma.account.findMany({
      where: { userId, id: { in: [...accountIds] } },
      select: { id: true },
    }),
    prisma.category.findMany({
      where: { userId, id: { in: [...categoryIds] } },
      select: { id: true },
    }),
    prisma.categorizationRule.findMany({
      where: { userId, id: { in: [...ruleIds] } },
      select: { id: true },
    }),
    prisma.goal.findMany({
      where: { userId, id: { in: [...goalIds] } },
      select: { id: true, accountId: true },
    }),
  ]);

  const existingAccounts = new Set(accounts.map((account) => account.id));
  const existingCategories = new Set(categories.map((category) => category.id));
  const existingRules = new Set(rules.map((rule) => rule.id));
  const goalAccounts = new Map(goals.map((goal) => [goal.id, goal.accountId]));
  const issues: OverrideIssue[] = [];

  for (const override of overrides) {
    switch (override.type) {
      case 'oneOff':
      case 'newRecurring':
        if (!existingAccounts.has(override.accountId)) {
          issues.push({ overrideId: override.id, referenceId: override.accountId, reason: 'Account not found' });
        }
        if (override.categoryId && !existingCategories.has(override.categoryId)) {
          issues.push({ overrideId: override.id, referenceId: override.categoryId, reason: 'Category not found' });
        }
        break;
      case 'recurringOverride':
        if (!existingRules.has(override.ruleId)) {
          issues.push({ overrideId: override.id, referenceId: override.ruleId, reason: 'Recurring rule not found' });
        }
        break;
      case 'budgetOverride':
        if (!existingCategories.has(override.categoryId)) {
          issues.push({ overrideId: override.id, referenceId: override.categoryId, reason: 'Category not found' });
        }
        break;
      case 'goalContribution': {
        if (!existingAccounts.has(override.sourceAccountId)) {
          issues.push({ overrideId: override.id, referenceId: override.sourceAccountId, reason: 'Source account not found' });
        }
        const fundingAccount = goalAccounts.get(override.goalId);
        if (!fundingAccount) {
          issues.push({ overrideId: override.id, referenceId: override.goalId, reason: 'Goal not found' });
        } else if (fundingAccount === override.sourceAccountId) {
          issues.push({
            overrideId: override.id,
            referenceId: override.sourceAccountId,
            reason: 'Source and funding accounts must differ',
          });
        }
        break;
      }
      case 'goalOverride':
        if (!goalAccounts.has(override.goalId)) {
          issues.push({ overrideId: override.id, referenceId: override.goalId, reason: 'Goal not found' });
        }
        break;
    }
  }

  return issues;
}
