import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';

/**
 * Report whether two-factor authentication is enabled for the signed-in user.
 */
export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        twoFactorSecret: true,
        twoFactorConfirmed: true,
        twoFactorRecoveryCodes: true,
      },
    });

    const recoveryCodes = user?.twoFactorRecoveryCodes
      ? user.twoFactorRecoveryCodes.split('\n').filter(Boolean).length
      : 0;

    // A stored secret alone is only a pending setup: the user might have
    // scanned the QR code and then abandoned it. Report `enabled` only once
    // the setup has been confirmed with a valid code.
    const hasSecret = Boolean(user?.twoFactorSecret);
    const enabled = hasSecret && Boolean(user?.twoFactorConfirmed);

    return NextResponse.json({
      enabled,
      pending: hasSecret && !enabled,
      recoveryCodesRemaining: recoveryCodes,
    });
  } catch (error) {
    console.error('GET /api/auth/2fa/status error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
