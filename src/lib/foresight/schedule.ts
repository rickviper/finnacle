export type Frequency = 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY';

/** Advance a date without writing to or reading from the database. */
export function advanceDate(from: Date, frequency: Frequency): Date {
  const next = new Date(from);

  switch (frequency) {
    case 'WEEKLY':
      next.setDate(next.getDate() + 7);
      break;
    case 'MONTHLY': {
      const day = next.getDate();
      next.setDate(1);
      next.setMonth(next.getMonth() + 1);
      const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      next.setDate(Math.min(day, lastDay));
      break;
    }
    case 'QUARTERLY': {
      const day = next.getDate();
      next.setDate(1);
      next.setMonth(next.getMonth() + 3);
      const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      next.setDate(Math.min(day, lastDay));
      break;
    }
    case 'YEARLY': {
      const day = next.getDate();
      next.setDate(1);
      next.setFullYear(next.getFullYear() + 1);
      const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      next.setDate(Math.min(day, lastDay));
      break;
    }
  }

  return next;
}
