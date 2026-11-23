'use client';

import * as React from 'react';
import { useSession } from 'next-auth/react';
import { isSupportedCurrency } from '@/lib/currencies';

interface CurrencyContextValue {
  /** The user's preferred currency code, e.g. "INR". */
  currency: string;
  /**
   * Format an amount using the user's preferred currency. Pass a currency to
   * override it (an account carries its own currency).
   */
  formatCurrency: (amount: number, currencyOverride?: string) => string;
  /**
   * Re-read the preference from the server. Call after a settings change so
   * the new currency applies without a page reload.
   */
  refresh: () => Promise<void>;
}

/**
 * Format with a safe fallback, an unknown code must never throw.
 */
function formatWith(amount: number, code: string): string {
  const currency = isSupportedCurrency(code) ? code : 'INR';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return amount.toFixed(2);
  }
}

const DEFAULT_CURRENCY = 'INR';

const CurrencyContext = React.createContext<CurrencyContextValue>({
  currency: DEFAULT_CURRENCY,
  formatCurrency: (amount, currencyOverride = DEFAULT_CURRENCY) =>
    formatWith(amount, currencyOverride),
  refresh: async () => {},
});

export function CurrencyProvider({ children }: { children: React.ReactNode }) {
  const { data: session } = useSession();
  const [currency, setCurrency] = React.useState(DEFAULT_CURRENCY);

  const refresh = React.useCallback(async () => {
    if (!session?.user?.id) return;
    try {
      const res = await fetch('/api/auth/appearance');
      if (!res.ok) return;
      const { preferences } = await res.json();
      if (preferences?.currency) {
        setCurrency(preferences.currency);
      }
    } catch {
      // Keep the current currency if preferences cannot be loaded.
    }
  }, [session?.user?.id]);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = React.useMemo<CurrencyContextValue>(
    () => ({
      currency,
      formatCurrency: (amount: number, currencyOverride?: string) =>
        formatWith(amount, currencyOverride ?? currency),
      refresh,
    }),
    [currency, refresh]
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

/**
 * The user's preferred currency and a formatter bound to it.
 */
export function useCurrency(): CurrencyContextValue {
  return React.useContext(CurrencyContext);
}
