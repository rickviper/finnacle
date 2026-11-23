import { prisma } from '@/lib/prisma';

/**
 * Shared presentation logic for savings goals.
 *
 * A goal's progress is never stored: it is the funding account's balance,
 * clamped at zero (an overdrawn account has saved nothing). That keeps the
 * card and the ledger from ever disagreeing.
 */
interface GoalRecord {
  id: string;
  name: string;
  targetAmount: number;
  targetDate: Date | null;
  notes: string | null;
  account: { id: string; name: string; balance: number; currency: string };
}

export interface GoalView {
  id: string;
  name: string;
  targetAmount: number;
  targetDate: string | null;
  notes: string | null;
  saved: number;
  remaining: number;
  /** 0 to 1, uncapped so the bar can show an overshoot. */
  progress: number;
  achieved: boolean;
  /** Amount to put aside each month to hit `targetDate`, null without one. */
  monthlyNeeded: number | null;
  account: { id: string; name: string };
}

const MS_PER_MONTH = 30.44 * 24 * 60 * 60 * 1000;

export function presentGoal(goal: GoalRecord): GoalView {
  const saved = Math.max(0, goal.account.balance);
  const remaining = Math.max(0, goal.targetAmount - saved);
  const achieved = remaining === 0;
  const progress = goal.targetAmount > 0 ? saved / goal.targetAmount : 0;

  let monthlyNeeded: number | null = null;
  if (goal.targetDate && !achieved) {
    const monthsLeft =
      (goal.targetDate.getTime() - Date.now()) / MS_PER_MONTH;
    if (monthsLeft > 0) {
      monthlyNeeded = remaining / monthsLeft;
    }
  }

  return {
    id: goal.id,
    name: goal.name,
    targetAmount: goal.targetAmount,
    targetDate: goal.targetDate ? goal.targetDate.toISOString() : null,
    notes: goal.notes,
    saved,
    remaining,
    progress,
    achieved,
    monthlyNeeded,
    account: { id: goal.account.id, name: goal.account.name },
  };
}

/**
 * Load the goals of one user, newest first, with the funding account joined
 * so progress can be computed without a second query.
 */
export async function listGoals(userId: string): Promise<GoalView[]> {
  const goals = await prisma.goal.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    include: {
      account: { select: { id: true, name: true, balance: true, currency: true } },
    },
  });

  return goals.map(presentGoal);
}
