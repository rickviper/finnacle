/**
 * A small in-process rate limiter for authentication endpoints.
 *
 * The state lives in a module-level map, which is adequate for a single
 * server instance. If the app ever scales horizontally, this module is the
 * single place to swap for a shared store (Redis, a database table, ...).
 *
 * Buckets are keyed by arbitrary strings; callers compose keys from the
 * client IP and the account identifier so that neither alone can exhaust the
 * other's budget.
 */

interface Bucket {
  count: number;
  /** Epoch ms when the window resets. */
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

/** How often idle buckets are swept out of the map. */
const SWEEP_INTERVAL_MS = 60 * 1000;

let lastSweep = Date.now();

function sweep(now: number): void {
  if (now - lastSweep < SWEEP_INTERVAL_MS) return;
  lastSweep = now;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

interface RateLimitResult {
  /** Whether the call is allowed under the limit. */
  allowed: boolean;
  /** Seconds until the caller may retry (only set when blocked). */
  retryAfterSeconds: number;
}

/**
 * Record one attempt for `key` and report whether it is allowed.
 *
 * A window of `windowMs` allows at most `limit` attempts.
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  sweep(now);

  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  bucket.count += 1;
  if (bucket.count > limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Build a rate-limit key from the client IP and an account identifier
 * (typically the email). Either component may be missing.
 */
export function rateLimitKey(scope: string, ip: string | null, id?: string | null): string {
  return [scope, ip ?? 'unknown-ip', id ?? 'unknown-id'].join(':');
}
