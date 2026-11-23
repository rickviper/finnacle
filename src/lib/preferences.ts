import { prisma } from '@/lib/prisma';

export const THEME_COOKIE = 'finnacle-theme';

export type Theme = 'light' | 'dark' | 'system';

export const THEMES: Theme[] = ['light', 'dark', 'system'];

export interface UserPreferences {
  theme: Theme;
  currency: string;
  emailNotifications: boolean;
  budgetAlerts: boolean;
  weeklySummary: boolean;
  monthlyReport: boolean;
}

/**
 * Read a user's preferences, creating the row on first use so callers always
 * get a complete set of values.
 */
export async function getPreferences(userId: string): Promise<UserPreferences> {
  // upsert rather than find-then-create: two concurrent requests for a user
  // without a row would otherwise race on the unique userId constraint.
  const existing = await prisma.userPreferences.upsert({
    where: { userId },
    create: { userId },
    update: {},
  });

  return {
    theme: existing.theme as Theme,
    currency: existing.currency,
    emailNotifications: existing.emailNotifications,
    budgetAlerts: existing.budgetAlerts,
    weeklySummary: existing.weeklySummary,
    monthlyReport: existing.monthlyReport,
  };
}

/**
 * Update (or create) a user's preferences. Only the provided keys are changed.
 */
export async function updatePreferences(
  userId: string,
  patch: Partial<UserPreferences>
): Promise<UserPreferences> {
  const data: Record<string, unknown> = {};
  if (patch.theme !== undefined) data.theme = patch.theme;
  if (patch.currency !== undefined) data.currency = patch.currency;
  if (patch.emailNotifications !== undefined) {
    data.emailNotifications = patch.emailNotifications;
  }
  if (patch.budgetAlerts !== undefined) data.budgetAlerts = patch.budgetAlerts;
  if (patch.weeklySummary !== undefined) data.weeklySummary = patch.weeklySummary;
  if (patch.monthlyReport !== undefined) data.monthlyReport = patch.monthlyReport;

  const updated = await prisma.userPreferences.upsert({
    where: { userId },
    create: { userId, ...data },
    update: data,
  });

  return {
    theme: updated.theme as Theme,
    currency: updated.currency,
    emailNotifications: updated.emailNotifications,
    budgetAlerts: updated.budgetAlerts,
    weeklySummary: updated.weeklySummary,
    monthlyReport: updated.monthlyReport,
  };
}
