import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { decrypt } from '@/lib/crypto';
import {
  generateRecoveryCodes,
  hashRecoveryCode,
  verifyCode,
} from '@/lib/totp';

const confirmSchema = z.object({
  code: z.string().min(1, 'Verification code is required'),
});

/**
 * Confirm a two-factor setup by proving the user can generate a code with
 * the secret that was handed out by `/api/auth/2fa/setup`.
 *
 * On success 2FA is enabled and a fresh set of recovery codes is returned.
 * They are shown exactly once, so the UI must prompt the user to save them.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = confirmSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { code } = parsed.data;

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { twoFactorSecret: true },
    });
    if (!user?.twoFactorSecret) {
      return NextResponse.json(
        { error: 'No two-factor setup in progress' },
        { status: 400 }
      );
    }

    const secret = decrypt(user.twoFactorSecret);
    if (!secret) {
      return NextResponse.json(
        { error: 'Stored two-factor secret could not be read' },
        { status: 400 }
      );
    }

    if (!verifyCode(secret, code)) {
      return NextResponse.json({ error: 'Invalid verification code' }, { status: 400 });
    }

    const recoveryCodes = generateRecoveryCodes();
    const hashed = recoveryCodes.map(hashRecoveryCode).join('\n');

    await prisma.user.update({
      where: { id: session.user.id },
      data: {
        twoFactorRecoveryCodes: hashed,
        // Only now is 2FA considered enabled: sign-in will demand a code.
        twoFactorConfirmed: true,
      },
    });

    return NextResponse.json({ success: true, recoveryCodes });
  } catch (error) {
    console.error('POST /api/auth/2fa/confirm error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
