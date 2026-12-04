import { prisma } from '@/lib/prisma';
import { SupportedCurrency } from '@/lib/currencies';
import { withUserWriteLock } from '@/lib/write-lock';

/**
 * Offline estimates used only to pre-fill the manual-rate dialog when the
 * live rate source is unreachable. They are never applied silently: without
 * the internet the user is asked to confirm or correct the rate.
 */
const FALLBACK_USD_RATES: Record<SupportedCurrency, number> = {
  USD: 1,
  INR: 88.5,
  EUR: 0.92,
  GBP: 0.79,
  CAD: 1.37,
  AUD: 1.53,
  JPY: 152,
  CHF: 0.88,
};

const RATE_TIMEOUT_MS = 4000;

/** Rate source, overridable for self-hosted or offline deployments. */
const RATE_API_URL =
  process.env.FX_API_URL ?? 'https://api.frankfurter.dev/v1';

/**
 * How much 1 unit of `from` is worth in `to`, at the latest available rate.
 * Returns null when the rate source cannot be reached, so the caller can ask
 * the user for a manual rate instead of guessing.
 */
export async function getLatestRate(
  from: SupportedCurrency,
  to: SupportedCurrency
): Promise<number | null> {
  if (from === to) return 1;

  try {
    const res = await fetch(
      `${RATE_API_URL}/latest?base=${from}&symbols=${to}`,
      { signal: AbortSignal.timeout(RATE_TIMEOUT_MS) }
    );
    if (res.ok) {
      const json = (await res.json()) as { rates?: Record<string, number> };
      const rate = json.rates?.[to];
      if (typeof rate === 'number' && Number.isFinite(rate) && rate > 0) {
        return rate;
      }
    }
  } catch {
    // Offline or rate source unavailable: let the caller ask for a manual rate.
  }

  return null;
}

/** The offline estimate for a pair, used to pre-fill the manual-rate dialog. */
export function getFallbackRate(from: SupportedCurrency, to: SupportedCurrency): number {
  if (from === to) return 1;
  return FALLBACK_USD_RATES[to] / FALLBACK_USD_RATES[from];
}

/**
 * Convert every stored amount of a user into `to` using `rate` (1 unit of
 * `from` in `to`). Returns false when another conversion changed the ledger
 * currency first, so the caller can reject the stale request instead of
 * multiplying the amounts a second time.
 */
export async function convertUserCurrency(
  userId: string,
  from: SupportedCurrency,
  to: SupportedCurrency,
  rate: number
): Promise<boolean> {
  if (from === to) return true;
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error('Conversion rate must be a positive finite number');
  }

  return withUserWriteLock(userId, () => convertUserCurrencyLocked(userId, from, to, rate));
}

async function convertUserCurrencyLocked(
  userId: string,
  from: SupportedCurrency,
  to: SupportedCurrency,
  rate: number
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    // The guard belongs inside the transaction with the writes. Checking the
    // preference in the route would allow two concurrent requests to convert
    // the same starting balances independently.
    const current = await tx.userPreferences.findUnique({
      where: { userId },
      select: { currency: true },
    });
    if (current?.currency !== from) return false;

    await tx.transaction.updateMany({
      where: { userId },
      data: { amount: { multiply: rate } },
    });
    await tx.account.updateMany({
      where: { userId },
      data: { balance: { multiply: rate }, currency: to },
    });
    await tx.budget.updateMany({
      where: { userId },
      data: {
        amount: { multiply: rate },
        rolloverAmount: { multiply: rate },
        spent: { multiply: rate },
      },
    });
    await tx.categorizationRule.updateMany({
      where: { userId, amount: { not: null } },
      data: { amount: { multiply: rate } },
    });
    await tx.goal.updateMany({
      where: { userId },
      data: { targetAmount: { multiply: rate } },
    });
    await tx.foresightContribution.updateMany({
      where: { userId },
      data: { monthlyAmount: { multiply: rate } },
    });
    await tx.userPreferences.update({
      where: { userId },
      data: { currency: to },
    });

    return true;
  });
}
