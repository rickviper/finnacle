/**
 * Currencies the app accepts for accounts and user preferences.
 *
 * `Account.currency` used to be a free-text string, so one bad import could
 * crash the whole dashboard with a `RangeError` from `Intl.NumberFormat`.
 * Every write path validates against this list, and display code falls back
 * safely (see `formatCurrency` in `lib/utils.ts`).
 */
export const SUPPORTED_CURRENCIES = [
  'INR',
  'USD',
  'EUR',
  'GBP',
  'CAD',
  'AUD',
  'JPY',
  'CHF',
] as const;

export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

/** True when the value is a currency code this app can format. */
export function isSupportedCurrency(value: unknown): value is SupportedCurrency {
  return (
    typeof value === 'string' &&
    (SUPPORTED_CURRENCIES as readonly string[]).includes(value)
  );
}
