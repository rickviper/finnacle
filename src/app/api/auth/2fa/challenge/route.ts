import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { checkRateLimit, rateLimitKey } from '@/lib/rate-limit';
import { clientIp } from '@/lib/sessions';

const challengeSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

/**
 * Tell the sign-in form whether the credentials step needs a TOTP code.
 *
 * The password is verified here, so the response leaks nothing about
 * accounts the caller cannot already authenticate into: a wrong password
 * gets a 401 and no information. The credentials provider in `src/auth.ts`
 * verifies everything again when the form finally calls `signIn`.
 */
export async function POST(request: NextRequest) {
  try {
    const ip = clientIp(request);
    const body = await request.json();
    const parsed = challengeSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { email, password } = parsed.data;

    const limit = checkRateLimit(
      rateLimitKey('2fa-challenge', ip, email.toLowerCase()),
      10,
      60 * 1000
    );
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many attempts. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: { passwordHash: true, twoFactorSecret: true, twoFactorConfirmed: true },
    });

    if (!user?.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
    }

    const requires2FA = Boolean(user.twoFactorSecret) && user.twoFactorConfirmed;

    return NextResponse.json({ requires2FA });
  } catch (error) {
    console.error('POST /api/auth/2fa/challenge error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
