import { advanceDate } from './schedule';
import { explainForesight } from './explain';
import type {
  ForesightSnapshot,
  ProjectionMonth,
  ProjectionResult,
  ScenarioOverride,
} from './types';

interface EngineOptions {
  horizonMonths?: number;
}

function cents(value: number): number {
  return Math.round(value * 100) / 100;
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function nextMonthStart(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 1);
}

function sumBalances(balances: Map<string, number>, variableNet: number): number {
  let total = variableNet;
  for (const balance of balances.values()) total += balance;
  return cents(total);
}

function progress(saved: number, target: number): number {
  return target > 0 ? Math.max(0, saved) / target : 0;
}

/** Calculate a snapshot without reading or mutating the database. */
function calculateForesight(
  snapshot: ForesightSnapshot,
  overrides: ScenarioOverride[],
  options: EngineOptions = {}
): Omit<ProjectionResult, 'explanations'> {
  const horizonMonths = options.horizonMonths ?? 12;
  const baseDate = new Date(snapshot.baseAt);
  const firstMonth = nextMonthStart(baseDate);
  const accountBalances = new Map(
    snapshot.accounts.map((account) => [account.id, account.balance])
  );
  const accountNames = new Map(snapshot.accounts.map((account) => [account.id, account.name]));
  const goalById = new Map(snapshot.goals.map((goal) => [goal.id, goal]));
  const budgetByCategory = new Map(snapshot.budgets.map((budget) => [budget.categoryId, budget]));

  for (const override of overrides) {
    if (override.type === 'budgetOverride' && !budgetByCategory.has(override.categoryId)) {
      budgetByCategory.set(override.categoryId, {
        categoryId: override.categoryId,
        amount: 0,
        rolloverAmount: 0,
        spent: 0,
        month: firstMonth.getMonth() + 1,
        year: firstMonth.getFullYear(),
        rollover: false,
      });
    }
  }

  const recurringOverrides = new Map(
    overrides
      .filter(
        (override): override is Extract<ScenarioOverride, { type: 'recurringOverride' }> =>
          override.type === 'recurringOverride'
      )
      .map((override) => [override.ruleId, override])
  );
  const schedules = snapshot.recurring
    .map((rule) => {
      const override = recurringOverrides.get(rule.id);
      return {
        ...rule,
        amount: override?.amount ?? rule.amount,
        active: override?.isActive ?? true,
        occurrence: new Date(rule.nextDate),
      };
    })
    .filter((rule) => rule.active);

  for (const override of overrides) {
    if (override.type !== 'newRecurring') continue;
    schedules.push({
      id: override.id,
      accountId: override.accountId,
      categoryId: override.categoryId ?? null,
      merchant: override.merchant,
      amount: override.amount,
      frequency: override.frequency,
      nextDate: firstMonth.toISOString(),
      active: true,
      occurrence: new Date(
        firstMonth.getFullYear(),
        firstMonth.getMonth() + override.startMonthIndex,
        1
      ),
    });
  }

  const contributionSchedules = snapshot.contributions.map((contribution) => ({
    ...contribution,
    occurrence: new Date(contribution.nextDate),
  }));

  const goalOutcomes: ProjectionResult['goalOutcomes'] = {};
  for (const goal of snapshot.goals) {
    const saved = Math.max(0, accountBalances.get(goal.accountId) ?? 0);
    const target = goal.targetAmount;
    goalOutcomes[goal.id] = {
      achievedMonth: saved >= target ? monthKey(baseDate) : null,
      finalSaved: saved,
      target,
      progress: progress(saved, target),
    };
  }

  const months: ProjectionMonth[] = [];
  let variableNet = 0;
  let firstShortfall: ProjectionResult['firstShortfall'] = null;
  const previousBudgetRemaining = new Map<string, number>();
  for (const budget of snapshot.budgets) {
    previousBudgetRemaining.set(
      budget.categoryId,
      budget.amount + budget.rolloverAmount - budget.spent
    );
  }

  for (let monthIndex = 0; monthIndex < horizonMonths; monthIndex++) {
    const monthStart = new Date(
      firstMonth.getFullYear(),
      firstMonth.getMonth() + monthIndex,
      1
    );
    const followingMonth = nextMonthStart(monthStart);
    const key = monthKey(monthStart);
    const openingNetWorth = sumBalances(accountBalances, variableNet);
    let income = snapshot.baseline.income;
    let expenses = snapshot.baseline.expense;
    let goalContributions = 0;
    const categorySpending = new Map<string, number>();

    variableNet += snapshot.baseline.income - snapshot.baseline.expense;

    const postAmount = (
      accountId: string,
      amount: number,
      categoryId: string | null
    ) => {
      accountBalances.set(
        accountId,
        cents((accountBalances.get(accountId) ?? 0) + amount)
      );
      if (amount >= 0) income += amount;
      else {
        expenses += Math.abs(amount);
        if (categoryId) {
          categorySpending.set(
            categoryId,
            (categorySpending.get(categoryId) ?? 0) + Math.abs(amount)
          );
        }
      }
    };

    for (const schedule of schedules) {
      // Past-due occurrences belong to the live ledger's present, not to a
      // future scenario. Skip them without writing anything.
      while (schedule.occurrence < monthStart) {
        schedule.occurrence = advanceDate(schedule.occurrence, schedule.frequency);
      }
      let guard = 0;
      while (schedule.occurrence < followingMonth && guard < 120) {
        postAmount(schedule.accountId, schedule.amount, schedule.categoryId);
        schedule.occurrence = advanceDate(schedule.occurrence, schedule.frequency);
        guard++;
      }
    }

    for (const contribution of contributionSchedules) {
      const goal = goalById.get(contribution.goalId);
      if (!goal || goal.accountId === contribution.sourceAccountId) continue;
      while (contribution.occurrence < monthStart) {
        contribution.occurrence = advanceDate(contribution.occurrence, 'MONTHLY');
      }
      while (contribution.occurrence < followingMonth) {
        accountBalances.set(
          contribution.sourceAccountId,
          cents(
            (accountBalances.get(contribution.sourceAccountId) ?? 0) -
              contribution.monthlyAmount
          )
        );
        accountBalances.set(
          goal.accountId,
          cents((accountBalances.get(goal.accountId) ?? 0) + contribution.monthlyAmount)
        );
        goalContributions += contribution.monthlyAmount;
        contribution.occurrence = advanceDate(contribution.occurrence, 'MONTHLY');
      }
    }

    for (const override of overrides) {
      if (override.type === 'oneOff' && override.monthIndex === monthIndex) {
        postAmount(override.accountId, override.amount, override.categoryId ?? null);
      }

      if (
        override.type === 'goalContribution' &&
        override.startMonthIndex <= monthIndex
      ) {
        const goal = goalById.get(override.goalId);
        if (!goal || goal.accountId === override.sourceAccountId) continue;
        const amount = override.monthlyAmount;
        accountBalances.set(
          override.sourceAccountId,
          cents((accountBalances.get(override.sourceAccountId) ?? 0) - amount)
        );
        accountBalances.set(
          goal.accountId,
          cents((accountBalances.get(goal.accountId) ?? 0) + amount)
        );
        goalContributions += amount;
      }
    }

    const closingNetWorth = sumBalances(accountBalances, variableNet);
    const goalStates: ProjectionMonth['goals'] = {};
    for (const goal of snapshot.goals) {
      const targetOverride = overrides.find(
        (override): override is Extract<ScenarioOverride, { type: 'goalOverride' }> =>
          override.type === 'goalOverride' && override.goalId === goal.id
      );
      const target = targetOverride?.targetAmount ?? goal.targetAmount;
      const saved = Math.max(0, accountBalances.get(goal.accountId) ?? 0);
      const achieved = saved >= target;
      goalStates[goal.id] = {
        saved: cents(saved),
        target,
        progress: progress(saved, target),
        achieved,
      };
      const outcome = goalOutcomes[goal.id];
      if (achieved && !outcome.achievedMonth) outcome.achievedMonth = key;
      outcome.finalSaved = cents(saved);
      outcome.target = target;
      outcome.progress = progress(saved, target);
    }

    const budgetStates: ProjectionMonth['budgets'] = {};
    for (const budget of budgetByCategory.values()) {
      const override = overrides.find(
        (item): item is Extract<ScenarioOverride, { type: 'budgetOverride' }> =>
          item.type === 'budgetOverride' && item.categoryId === budget.categoryId
      );
      const baseAmount = override?.amount ?? budget.amount;
      const carry = budget.rollover
        ? Math.max(0, previousBudgetRemaining.get(budget.categoryId) ?? 0)
        : 0;
      const effective = baseAmount + carry;
      const spent = categorySpending.get(budget.categoryId) ?? 0;
      const remaining = effective - spent;
      budgetStates[budget.categoryId] = {
        spent: cents(spent),
        effective: cents(effective),
        remaining: cents(remaining),
        percentUsed: effective > 0 ? Math.round((spent / effective) * 100) : 0,
      };
      previousBudgetRemaining.set(budget.categoryId, remaining);
    }

    months.push({
      key,
      openingNetWorth,
      income: cents(income),
      expenses: cents(expenses),
      goalContributions: cents(goalContributions),
      closingNetWorth,
      accountBalances: Object.fromEntries(accountBalances),
      goals: goalStates,
      budgets: budgetStates,
    });

    if (!firstShortfall) {
      for (const account of snapshot.accounts) {
        const balance = accountBalances.get(account.id) ?? 0;
        if (balance < 0) {
          firstShortfall = {
            month: key,
            accountId: account.id,
            accountName: accountNames.get(account.id) ?? account.id,
            amount: cents(Math.abs(balance)),
          };
          break;
        }
      }
    }
  }

  return {
    currency: snapshot.currency,
    months,
    firstShortfall,
    goalOutcomes,
    safeDailySpend: calculateSafeDailySpend(snapshot),
  };
}

/** Project both paths and explain their differences with the same inputs. */
export function projectForesight(
  snapshot: ForesightSnapshot,
  overrides: ScenarioOverride[],
  options: EngineOptions = {}
): ProjectionResult {
  const scenario = calculateForesight(snapshot, overrides, options);
  const baseline = calculateForesight(snapshot, [], options);
  return {
    ...scenario,
    explanations: explainForesight(snapshot, overrides, scenario, baseline),
  };
}

function calculateSafeDailySpend(snapshot: ForesightSnapshot): number {
  const now = new Date(snapshot.baseAt);
  const nextMonth = nextMonthStart(now);
  const cash = snapshot.accounts
    .filter((account) => account.type === 'CHECKING' || account.type === 'SAVINGS')
    .reduce((sum, account) => sum + account.balance, 0);
  const remainingRecurring = snapshot.recurring
    .filter((rule) => {
      const next = new Date(rule.nextDate);
      return next >= now && next < nextMonth && rule.amount < 0;
    })
    .reduce((sum, rule) => sum + Math.abs(rule.amount), 0);
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = Math.max(1, daysInMonth - now.getDate());
  return cents(Math.max(0, cash - remainingRecurring) / daysLeft);
}
