/**
 * Fields safe to return to the client for an Account. The ledger currency is
 * the user's preference, so `currency` here is always that same code.
 */
export const ACCOUNT_PUBLIC_SELECT = {
  id: true,
  name: true,
  type: true,
  balance: true,
  currency: true,
  createdAt: true,
  updatedAt: true,
} as const;
