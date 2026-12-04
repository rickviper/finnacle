import type {
  ForesightExplanation,
  ForesightSnapshot,
  ProjectionResult,
  ScenarioOverride,
} from './types';

function money(value: number, currency: string): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function projectedMonth(snapshot: ForesightSnapshot, index: number): string {
  const base = new Date(snapshot.baseAt);
  const month = new Date(base.getFullYear(), base.getMonth() + 1 + index, 1);
  return `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
}

function describeOverride(
  snapshot: ForesightSnapshot,
  override: ScenarioOverride
): string {
  const currency = snapshot.currency;
  switch (override.type) {
    case 'oneOff':
      return `${override.merchant}: ${money(override.amount, currency)} in ${projectedMonth(snapshot, override.monthIndex)}.`;
    case 'newRecurring':
      return `${override.merchant}: ${money(override.amount, currency)} ${override.frequency.toLowerCase()} from ${projectedMonth(snapshot, override.startMonthIndex)}.`;
    case 'recurringOverride': {
      const rule = snapshot.recurring.find((item) => item.id === override.ruleId);
      const name = rule?.merchant ?? override.ruleId;
      const changes = [
        override.amount === undefined ? null : `amount ${money(override.amount, currency)}`,
        override.isActive === undefined ? null : override.isActive ? 'active' : 'paused',
      ].filter(Boolean);
      return `${name}: ${changes.length > 0 ? changes.join(', ') : 'no effective change'}.`;
    }
    case 'budgetOverride': {
      const category = snapshot.categories.find((item) => item.id === override.categoryId);
      return `${category?.name ?? override.categoryId}: monthly budget set to ${money(override.amount, currency)}.`;
    }
    case 'goalContribution': {
      const goal = snapshot.goals.find((item) => item.id === override.goalId);
      const account = snapshot.accounts.find((item) => item.id === override.sourceAccountId);
      return `${goal?.name ?? override.goalId}: contribute ${money(override.monthlyAmount, currency)} monthly from ${account?.name ?? override.sourceAccountId}.`;
    }
    case 'goalOverride': {
      const goal = snapshot.goals.find((item) => item.id === override.goalId);
      const changes = [
        override.targetAmount === undefined
          ? null
          : `target ${money(override.targetAmount, currency)}`,
        override.targetDate === undefined
          ? null
          : override.targetDate
            ? `deadline ${override.targetDate}`
            : 'deadline cleared',
      ].filter(Boolean);
      return `${goal?.name ?? override.goalId}: ${changes.join(', ') || 'no effective change'}.`;
    }
  }
}

/** Explain the projection using only values already computed by the engine. */
export function explainForesight(
  snapshot: ForesightSnapshot,
  overrides: ScenarioOverride[],
  result: Omit<ProjectionResult, 'explanations'>,
  baseline: Omit<ProjectionResult, 'explanations'>
): ForesightExplanation {
  const currency = snapshot.currency;
  const summary: string[] = [];
  const finalScenario = result.months.at(-1)?.closingNetWorth ?? 0;
  const finalBaseline = baseline.months.at(-1)?.closingNetWorth ?? 0;
  const difference = finalScenario - finalBaseline;

  if (Math.abs(difference) < 0.005) {
    summary.push('This scenario ends with the same projected net worth as the current path.');
  } else {
    summary.push(
      `This scenario ends with ${money(Math.abs(difference), currency)} ${difference > 0 ? 'more' : 'less'} net worth than the current path.`
    );
  }

  for (const goal of snapshot.goals) {
    const scenarioMonth = result.goalOutcomes[goal.id]?.achievedMonth;
    const baselineMonth = baseline.goalOutcomes[goal.id]?.achievedMonth;
    if (scenarioMonth === baselineMonth) continue;
    if (scenarioMonth && baselineMonth) {
      summary.push(`${goal.name} is reached in ${scenarioMonth} instead of ${baselineMonth}.`);
    } else if (scenarioMonth) {
      summary.push(`${goal.name} is reached in ${scenarioMonth}; the current path does not reach it in this horizon.`);
    } else if (baselineMonth) {
      summary.push(`${goal.name} is no longer reached within the horizon; the current path reaches it in ${baselineMonth}.`);
    }
  }

  if (result.firstShortfall) {
    summary.push(
      `${result.firstShortfall.accountName} first runs short in ${result.firstShortfall.month} by ${money(result.firstShortfall.amount, currency)}.`
    );
  }

  const assumptions = overrides.length > 0
    ? overrides.map((override) => describeOverride(snapshot, override))
    : ['No overrides. The scenario follows the current path.'];

  const drivers = snapshot.recurring
    .slice()
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
    .slice(0, 3)
    .map(
      (rule) =>
        `${rule.merchant}: ${money(rule.amount, currency)} ${rule.frequency.toLowerCase()}.`
    );
  if (snapshot.baseline.income > 0) {
    drivers.push(`Average variable income: ${money(snapshot.baseline.income, currency)} per month.`);
  }
  if (snapshot.baseline.expense > 0) {
    drivers.push(`Average variable spending: ${money(snapshot.baseline.expense, currency)} per month.`);
  }

  const warnings: string[] = [];
  if (snapshot.accounts.length === 0) warnings.push('The baseline has no accounts.');
  if (snapshot.baseline.income === 0 && snapshot.baseline.expense === 0) {
    warnings.push('Variable cash flow is zero because there is no eligible three-month history.');
  }

  return { summary, assumptions, drivers, warnings };
}
