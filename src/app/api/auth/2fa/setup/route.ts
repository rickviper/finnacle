import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { encrypt } from '@/lib/crypto';
import { buildOtpAuthUri, generateSecret } from '@/lib/totp';
import QRCode from 'qrcode';

/**
 * Start setting up two-factor authentication.
 *
 * Returns a freshly generated secret and the QR code to scan. The secret is
 * stored immediately but 2FA is not enabled until the user proves they can
 * generate a code with it (see `/api/auth/2fa/confirm`).
 */
export async function POST(_request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { email: true, name: true },
    });
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const secret = generateSecret();
    const uri = buildOtpAuthUri(secret, {
      issuer: 'Finnacle',
      account: user.email,
    });

    const qrCodeDataUrl = await QRCode.toDataURL(uri, {
      margin: 1,
      width: 240,
      errorCorrectionLevel: 'M',
    });

    await prisma.user.update({
      where: { id: session.user.id },
      data: {
        twoFactorSecret: encrypt(secret),
        // The new secret is unproven: 2FA is not enabled (and sign-in does
        // not demand a code) until /api/auth/2fa/confirm succeeds.
        twoFactorConfirmed: false,
      },
    });

    return NextResponse.json({ secret, uri, qrCodeDataUrl });
  } catch (error) {
    console.error('POST /api/auth/2fa/setup error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
