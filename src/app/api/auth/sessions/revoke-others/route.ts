import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';

/**
 * Revoke every session except the one making the request.
 *
 * Useful when a device may have been lost.
 */
export async function POST(_request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const result = await prisma.userSession.updateMany({
      where: {
        userId: session.user.id,
        revokedAt: null,
        // The token carries the `tokenId` of the caller's own session row;
        // every other device gets revoked.
        tokenId: { not: session.sessionId ?? '' },
      },
      data: { revokedAt: new Date() },
    });

    return NextResponse.json({ revoked: result.count });
  } catch (error) {
    console.error('POST /api/auth/sessions/revoke-others error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
