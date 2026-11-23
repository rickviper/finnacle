import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import { decrypt } from '@/lib/crypto';
import { verifyCode } from '@/lib/totp';

/**
 * Turn two-factor authentication off.
 *
 * Requires the account password *and* a valid code, so that a stolen session
 * alone cannot strip the second factor.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const password = typeof body?.password === 'string' ? body.password : '';
    const code = typeof body?.code === 'string' ? body.code : '';

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { passwordHash: true, twoFactorSecret: true },
    });
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    if (!user.passwordHash) {
      return NextResponse.json(
        { error: 'This account has no password set' },
        { status: 400 }
      );
    }

    const validPassword = await bcrypt.compare(password, user.passwordHash);
    if (!validPassword) {
      return NextResponse.json(
        { error: 'Current password is incorrect' },
        { status: 400 }
      );
    }

    if (user.twoFactorSecret) {
      const secret = decrypt(user.twoFactorSecret);
      if (!secret || !verifyCode(secret, code)) {
        return NextResponse.json(
          { error: 'Invalid verification code' },
          { status: 400 }
        );
      }
    }

    await prisma.user.update({
      where: { id: session.user.id },
      data: {
        twoFactorSecret: null,
        twoFactorConfirmed: false,
        twoFactorRecoveryCodes: null,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('POST /api/auth/2fa/disable error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
