import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';

/**
 * Revoke a single device session.
 *
 * The revoked session's token stops being honoured the next time it is
 * presented, so the device is effectively signed out.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    const target = await prisma.userSession.findFirst({
      where: { id, userId: session.user.id },
      select: { id: true, tokenId: true },
    });

    if (!target) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }

    await prisma.userSession.update({
      where: { id: target.id },
      data: { revokedAt: new Date() },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/auth/sessions/[id] error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
