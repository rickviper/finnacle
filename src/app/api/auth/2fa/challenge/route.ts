import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { checkRateLimit, rateLimitKey } from '@/lib/rate-limit';
import { clientIp } from '@/lib/sessions';
import { findUserByEmail, normalizeEmail } from '@/lib/email';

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

    const { password } = parsed.data;
    const email = normalizeEmail(parsed.data.email);

    const limit = checkRateLimit(
      rateLimitKey('2fa-challenge', ip, email),
      10,
      60 * 1000
    );
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many attempts. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
      );
    }

    const user = await findUserByEmail(email);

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
