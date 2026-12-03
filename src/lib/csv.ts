import { isValidDateOnly, parseDateOnly } from '@/lib/dates';

/**
 * Shared CSV handling for the bank-sync import.
 *
 * The same parser runs on the server (import) and in the browser (preview),
 * so a file that previews correctly imports identically. Parsing is a small
 * state machine rather than a naive `split(',')`: quoted fields may contain
 * commas, escaped quotes and even newlines.
 */

export interface CsvTable {
  headers: string[];
  /** One entry per data row, aligned with `headers`. */
  rows: string[][];
}

/**
 * Parse CSV text (RFC-4180-ish): quoted fields, `""` escapes, embedded
 * commas and newlines. Returns an empty table when there is no data.
 */
export function parseCsv(csvText: string): CsvTable {
  const rows: string[][] = [];
  let field = '';
  let row: string[] = [];
  let inQuotes = false;
  let started = false;

  const pushField = () => {
    row.push(field);
    field = '';
  };
  const pushRow = () => {
    pushField();
    // Skip completely empty lines (e.g. a trailing newline).
    if (row.some((cell) => cell !== '')) rows.push(row);
    row = [];
  };

  for (let i = 0; i < csvText.length; i++) {
    const char = csvText[i];

    if (inQuotes) {
      if (char === '"') {
        if (csvText[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      started = true;
      continue;
    }
    if (char === ',') {
      pushField();
      started = true;
      continue;
    }
    if (char === '\n' || char === '\r') {
      if (char === '\r' && csvText[i + 1] === '\n') i++;
      if (started || field !== '' || row.length > 0) pushRow();
      started = false;
      continue;
    }
    field += char;
    started = true;
  }

  if (started || field !== '' || row.length > 0) pushRow();

  if (rows.length === 0) return { headers: [], rows: [] };

  const headers = rows[0].map((h) => h.trim());
  return { headers, rows: rows.slice(1) };
}

/** The canonical column names the importer understands. */
export interface NormalizedCsvRow {
  rowNumber: number;
  date: string;
  merchant: string;
  amount: string;
  category: string;
  notes: string;
  pending: string;
}

/** Header variants (lower-cased) mapped to a canonical field. */
const HEADER_ALIASES: Record<string, keyof Omit<NormalizedCsvRow, 'rowNumber'>> = {
  date: 'date',
  transactiondate: 'date',
  transaction_date: 'date',
  'posted date': 'date',
  postingdate: 'date',
  posting_date: 'date',
  merchant: 'merchant',
  description: 'merchant',
  payee: 'merchant',
  name: 'merchant',
  amount: 'amount',
  transactionamount: 'amount',
  transaction_amount: 'amount',
  value: 'amount',
  category: 'category',
  notes: 'notes',
  memo: 'notes',
  note: 'notes',
  pending: 'pending',
};

/**
 * Map a raw CSV row (by header) onto the canonical field names. Unknown
 * columns are ignored; missing canonical fields come back as ''.
 */
export function normalizeCsvRow(table: CsvTable, rowIndex: number): NormalizedCsvRow {
  const raw = table.rows[rowIndex];
  const result: NormalizedCsvRow = {
    rowNumber: rowIndex + 2, // 1-based, +1 for the header row.
    date: '',
    merchant: '',
    amount: '',
    category: '',
    notes: '',
    pending: '',
  };

  table.headers.forEach((header, idx) => {
    const canonical = HEADER_ALIASES[header.trim().toLowerCase()];
    if (canonical) {
      result[canonical] = (raw[idx] ?? '').trim();
    }
  });

  return result;
}

/**
 * Parse a date in any of the formats banks actually export:
 * ISO timestamps, `YYYY-MM-DD`, `MM/DD/YYYY` and `DD.MM.YYYY`.
 * Returns null when the value cannot be understood.
 */
export function parseFlexibleDate(value: string): Date | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  // ISO 8601 (with or without time / timezone). A bank's date-only value is
  // a local calendar day, not UTC midnight that can fall in another month.
  if (/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(trimmed)) {
    const datePart = trimmed.slice(0, 10);
    if (!isValidDateOnly(datePart)) return null;
    if (trimmed.length === 10) return parseDateOnly(trimmed);
    const date = new Date(trimmed);
    return isNaN(date.getTime()) ? null : date;
  }

  // MM/DD/YYYY (US style is the most common slash format).
  const slash = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slash) {
    const [, month, day, year] = slash;
    const date = new Date(Number(year), Number(month) - 1, Number(day));
    if (
      date.getFullYear() !== Number(year) ||
      date.getMonth() !== Number(month) - 1 ||
      date.getDate() !== Number(day)
    ) {
      return null;
    }
    return date;
  }

  // DD.MM.YYYY (European dotted style).
  const dotted = trimmed.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (dotted) {
    const [, day, month, year] = dotted;
    const date = new Date(Number(year), Number(month) - 1, Number(day));
    if (
      date.getFullYear() !== Number(year) ||
      date.getMonth() !== Number(month) - 1 ||
      date.getDate() !== Number(day)
    ) {
      return null;
    }
    return date;
  }

  // Last resort: let the engine try (e.g. "Nov 5, 2026").
  const date = new Date(trimmed);
  return isNaN(date.getTime()) ? null : date;
}

/**
 * Parse an amount that may carry currency symbols, thousands separators,
 * spaces or accounting-style parentheses for negatives.
 * Returns null when nothing numeric remains.
 */
export function parseFlexibleAmount(value: string): number | null {
  let trimmed = value.trim();
  if (!trimmed) return null;

  const negative = /^\(.*\)$/.test(trimmed) || trimmed.startsWith('-');
  trimmed = trimmed.replace(/[()]/g, '');
  trimmed = trimmed.replace(/[$€£¥₹,\s]/g, '');
  if (!trimmed) return null;

  // parseFloat silently accepts a valid prefix (12.34.56 or 100USD). Number
  // requires the entire sanitized value to be numeric.
  const parsed = Number(trimmed);
  if (isNaN(parsed) || !isFinite(parsed)) return null;

  return negative ? -Math.abs(parsed) : parsed;
}

/** A stable YYYY-MM-DD key for a date. */
export function normalizeDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * A stable de-duplication hash for one transaction.
 *
 * The inputs are normalised (date as YYYY-MM-DD, amount rounded to cents)
 * so re-importing the same statement in a different date or amount format
 * is still recognised as a duplicate.
 */
export function transactionHash(
  date: Date,
  amount: number,
  merchant: string | null
): string {
  const str = `${normalizeDateKey(date)}|${amount.toFixed(2)}|${merchant ?? ''}`;
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(36);
}
