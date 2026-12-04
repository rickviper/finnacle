import crypto from 'node:crypto';
import type { ForesightSnapshot } from './types';

function canonical(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonical).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries
      .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Hash the ledger state, excluding timestamps and the revision itself. */
export function snapshotRevision(snapshot: ForesightSnapshot): string {
  const { baseAt: _baseAt, baseRevision: _baseRevision, ...state } = snapshot;
  return crypto.createHash('sha256').update(canonical(state)).digest('hex');
}
