const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parse YYYY-MM-DD as a real date at local midnight, or return null. */
export function parseDateOnly(value: string): Date | null {
  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);

  // JavaScript otherwise normalizes impossible dates into another month.
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function isValidDateOnly(value: string): boolean {
  return parseDateOnly(value) !== null;
}

/** Validate either a date-only value or an ISO timestamp with a real date. */
export function isValidDateOrDateTime(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}(?:T.+)?$/.test(value)) return false;
  if (!isValidDateOnly(value.slice(0, 10))) return false;
  return value.length === 10 || !Number.isNaN(new Date(value).getTime());
}

/** Format a Date for an `<input type="date">` in the user's local calendar. */
export function toLocalDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
