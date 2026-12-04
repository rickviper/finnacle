import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import type { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { z } from 'zod';
import { decrypt } from '@/lib/crypto';
import { hashRecoveryCode, verifyCode } from '@/lib/totp';
import { isSessionRevoked, clientIp } from '@/lib/sessions';
import { checkRateLimit, rateLimitKey } from '@/lib/rate-limit';
import { findUserByEmail, normalizeEmail } from '@/lib/email';

/** How often the session row's `lastSeenAt` is refreshed, in milliseconds. */
const LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000;

export const { handlers, signIn, signOut, auth } = NextAuth({
  pages: {
    signIn: '/auth/signin',
    error: '/auth/error',
  },
  providers: [
    Credentials({
      name: 'credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
        code: { label: 'Two-factor code', type: 'text' },
      },
      authorize: async (credentials, request) => {
        const parsed = z
          .object({
            email: z.string().email(),
            password: z.string().min(8),
            code: z.string().optional(),
          })
          .safeParse(credentials);

        if (!parsed.success) return null;

        const { password, code } = parsed.data;
        const email = normalizeEmail(parsed.data.email);

        // Throttle credential stuffing: at most 10 attempts per email+IP
        // pair per 15 minutes. A blocked attempt looks like any other
        // failed sign-in.
        const ip = clientIp(request as NextRequest);
        const limit = checkRateLimit(
          rateLimitKey('signin', ip, email),
          10,
          15 * 60 * 1000
        );
        if (!limit.allowed) return null;

        const user = await findUserByEmail(email);

        if (!user || !user.passwordHash) return null;

        const valid = await bcrypt.compare(password, user.passwordHash);
        if (!valid) return null;

        // Two-factor authentication is a second gate after the password. It
        // only applies once the setup has been confirmed: a stored secret on
        // its own may be an abandoned setup, and demanding a code for it
        // would lock the user out of their account.
        if (user.twoFactorSecret && user.twoFactorConfirmed) {
          if (!code) return null;

          const secret = decrypt(user.twoFactorSecret);
          if (!secret) return null;

          if (!verifyCode(secret, code)) {
            // The code may be a single-use recovery code instead of a TOTP.
            const hashed = hashRecoveryCode(code);
            const stored = (user.twoFactorRecoveryCodes ?? '').split('\n');
            const index = stored.indexOf(hashed);
            if (index === -1) return null;

            // Burn the recovery code so it cannot be used twice.
            stored.splice(index, 1);
            await prisma.user.update({
              where: { id: user.id },
              data: { twoFactorRecoveryCodes: stored.join('\n') },
            });
          }
        }

        // Record the device so it can be listed and revoked later.
        const tokenId = crypto.randomUUID();
        await prisma.userSession.create({
          data: {
            userId: user.id,
            tokenId,
            userAgent: request?.headers.get('user-agent') ?? null,
            ipAddress:
              request?.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
              request?.headers.get('x-real-ip') ??
              null,
          },
        });

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image,
          sessionId: tokenId,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        // The session id ties the token to a revocable device record.
        if ('sessionId' in user && typeof user.sessionId === 'string') {
          token.sessionId = user.sessionId;
        }
        return token;
      }

      // A token whose session was revoked must not be honoured.
      if (token.sessionId && (await isSessionRevoked(token.sessionId))) {
        return null as unknown as typeof token;
      }

      // Keep the device list fresh. `lastSeenAt` powers the ordering and the
      // pruning queries, but writing on every request would be wasteful, so
      // the update is throttled to once every few minutes per token.
      const now = Date.now();
      if (token.sessionId && now - (token.lastSeenSync ?? 0) > LAST_SEEN_THROTTLE_MS) {
        token.lastSeenSync = now;
        try {
          await prisma.userSession.updateMany({
            where: { tokenId: token.sessionId, revokedAt: null },
            data: { lastSeenAt: new Date() },
          });
        } catch {
          // A failed last-seen write must never break authentication.
        }
      }

      return token;
    },
    async session({ session, token }) {
      if (token.id && session.user) {
        session.user.id = token.id as string;
      }
      if (token.sessionId) {
        session.sessionId = token.sessionId;
      }
      return session;
    },
  },
  events: {
    async signOut(message) {
      if (!('token' in message)) return;
      const sessionId = message.token?.sessionId;
      if (typeof sessionId !== 'string') return;

      // Clearing the JWT cookie ends the browser session. Revoke its device
      // row too, otherwise the settings page keeps listing it as active.
      await prisma.userSession.updateMany({
        where: { tokenId: sessionId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    },
  },
  session: { strategy: 'jwt', maxAge: 30 * 24 * 60 * 60, updateAge: 24 * 60 * 60 },
  secret: process.env.AUTH_SECRET,
  trustHost: true,
});
