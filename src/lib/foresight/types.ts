import type { Frequency } from './schedule';

/**
 * Foresight calculation contract.
 *
 * - Projection starts with the next complete calendar month.
 * - Variable cash flow is the average of the last three complete months.
 * - Pending rows, transfers, and adjustments are not income or spending.
 * - Goal contributions are transfers between accounts, never new net worth.
 * - Preview never writes to the ledger.
 */
export interface ForesightAccount {
  id: string;
  name: string;
  type: string;
  balance: number;
  currency: string;
}

export interface ForesightRecurring {
  id: string;
  accountId: string;
  categoryId: string | null;
  merchant: string;
  amount: number;
  frequency: Frequency;
  nextDate: string;
}

export interface ForesightContribution {
  id: string;
  goalId: string;
  sourceAccountId: string;
  monthlyAmount: number;
  nextDate: string;
}

export interface ForesightGoal {
  id: string;
  accountId: string;
  name: string;
  targetAmount: number;
  targetDate: string | null;
}

export interface ForesightBudget {
  categoryId: string;
  amount: number;
  rolloverAmount: number;
  spent: number;
  month: number;
  year: number;
  rollover: boolean;
}

export interface ForesightSnapshot {
  baseAt: string;
  baseRevision: string;
  currency: string;
  categories: Array<{ id: string; name: string }>;
  accounts: ForesightAccount[];
  recurring: ForesightRecurring[];
  goals: ForesightGoal[];
  contributions: ForesightContribution[];
  budgets: ForesightBudget[];
  /** Average monthly figures from the last three complete months. */
  baseline: {
    income: number;
    expense: number;
  };
}

export type ScenarioOverride =
  | {
      id: string;
      type: 'oneOff';
      accountId: string;
      categoryId?: string | null;
      merchant: string;
      amount: number;
      /** Zero is the first projected month. */
      monthIndex: number;
    }
  | {
      id: string;
      type: 'newRecurring';
      accountId: string;
      categoryId?: string | null;
      merchant: string;
      amount: number;
      frequency: Frequency;
      startMonthIndex: number;
    }
  | {
      id: string;
      type: 'recurringOverride';
      ruleId: string;
      amount?: number;
      isActive?: boolean;
    }
  | {
      id: string;
      type: 'budgetOverride';
      categoryId: string;
      amount: number;
    }
  | {
      id: string;
      type: 'goalContribution';
      goalId: string;
      sourceAccountId: string;
      monthlyAmount: number;
      startMonthIndex: number;
    }
  | {
      id: string;
      type: 'goalOverride';
      goalId: string;
      targetAmount?: number;
      targetDate?: string | null;
    };

export interface GoalMonthState {
  saved: number;
  target: number;
  progress: number;
  achieved: boolean;
}

export interface BudgetMonthState {
  spent: number;
  effective: number;
  remaining: number;
  percentUsed: number;
}

export interface ProjectionMonth {
  key: string;
  openingNetWorth: number;
  income: number;
  expenses: number;
  goalContributions: number;
  closingNetWorth: number;
  accountBalances: Record<string, number>;
  goals: Record<string, GoalMonthState>;
  budgets: Record<string, BudgetMonthState>;
}

export interface ForesightExplanation {
  summary: string[];
  assumptions: string[];
  drivers: string[];
  warnings: string[];
}

export interface ProjectionResult {
  currency: string;
  explanations: ForesightExplanation;
  months: ProjectionMonth[];
  firstShortfall: {
    month: string;
    accountId: string;
    accountName: string;
    amount: number;
  } | null;
  goalOutcomes: Record<
    string,
    {
      achievedMonth: string | null;
      finalSaved: number;
      target: number;
      progress: number;
    }
  >;
  safeDailySpend: number;
}
