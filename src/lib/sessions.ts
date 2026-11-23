import { prisma } from '@/lib/prisma';
import { NextRequest } from 'next/server';

/**
 * Device/session bookkeeping.
 *
 * NextAuth issues a stateless JWT, so there is no server-side session record
 * to list or revoke. Each sign-in therefore also writes a `UserSession` row
 * keyed by the token's `jti`, and the token carries that id. Revoking a
 * session is then a matter of refusing to honour a token whose session has
 * been revoked.
 */

/** A short, human-readable description of the client that signed in. */
export function describeUserAgent(userAgent: string | null): string {
  if (!userAgent) return 'Unknown device';

  const browser = [
    { match: /Edg\//, name: 'Edge' },
    { match: /OPR\//, name: 'Opera' },
    { match: /Firefox\//, name: 'Firefox' },
    { match: /Chrome\//, name: 'Chrome' },
    { match: /Safari\//, name: 'Safari' },
  ].find((b) => b.match.test(userAgent))?.name;

  const platform = [
    { match: /Windows/, name: 'Windows' },
    { match: /iPhone|iPad|iPod/, name: 'iOS' },
    { match: /Android/, name: 'Android' },
    { match: /Macintosh|Mac OS/, name: 'macOS' },
    { match: /Linux/, name: 'Linux' },
  ].find((p) => p.match.test(userAgent))?.name;

  return [browser, platform].filter(Boolean).join(' on ') || 'Unknown device';
}

/** The client IP, taking the first entry of `x-forwarded-for`. */
export function clientIp(request: NextRequest): string | null {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return request.headers.get('x-real-ip');
}

/**
 * Whether the session behind a token has been revoked.
 *
 * A token without a session id cannot be revoked, so it is treated as valid.
 *
 * The JWT carries the `tokenId` (a random UUID) of the `UserSession` row, not
 * the row's primary key, so the lookup must go through the unique `tokenId`
 * column.
 */
export async function isSessionRevoked(sessionId: string | undefined): Promise<boolean> {
  if (!sessionId) return false;

  const session = await prisma.userSession.findUnique({
    where: { tokenId: sessionId },
    select: { revokedAt: true },
  });

  // A session row that no longer exists has been cleaned up or revoked.
  if (!session) return true;

  return session.revokedAt !== null;
}

/** Remove session rows that were revoked long ago, or that have expired. */
export async function pruneSessions(userId: string): Promise<void> {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 30);

  await prisma.userSession.deleteMany({
    where: {
      userId,
      OR: [
        { revokedAt: { lt: cutoff } },
        { lastSeenAt: { lt: cutoff } },
      ],
    },
  });
}
