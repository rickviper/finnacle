/**
 * Serialize financial writes for one user within the application process.
 *
 * Finnacle deliberately runs as a single-process SQLite app. A per-user lock
 * lets unrelated users proceed in parallel while preventing two requests for
 * the same ledger from calculating balance deltas from the same stale row.
 */
const globalForWriteLocks = globalThis as unknown as {
  finnacleUserWriteLocks?: Map<string, Promise<void>>;
};

const locks = (globalForWriteLocks.finnacleUserWriteLocks ??= new Map());

export async function withUserWriteLock<T>(
  userId: string,
  operation: () => Promise<T>
): Promise<T> {
  const previous = locks.get(userId) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = previous.then(() => current);
  locks.set(userId, tail);

  await previous;
  try {
    return await operation();
  } finally {
    release();
    if (locks.get(userId) === tail) locks.delete(userId);
  }
}
