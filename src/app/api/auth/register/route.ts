import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { checkRateLimit, rateLimitKey } from '@/lib/rate-limit';
import { clientIp } from '@/lib/sessions';
import { findUserByEmail, normalizeEmail } from '@/lib/email';

const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(100),
});

export async function POST(request: NextRequest) {
  try {
    const ip = clientIp(request);

    const body = await request.json();
    const parsed = registerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { name, password } = parsed.data;
    const email = normalizeEmail(parsed.data.email);

    // Keyed by IP + email, per the auth-hardening plan: throttling only a
    // bare IP would let one visitor lock everyone out of registration.
    const limit = checkRateLimit(
      rateLimitKey('register', ip, email),
      5,
      15 * 60 * 1000
    );
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many requests. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
      );
    }

    const existingUser = await findUserByEmail(email);
    if (existingUser) {
      return NextResponse.json(
        { error: 'Email already registered' },
        { status: 400 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const user = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
      },
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
      },
    });

    // Create default categories for the new user. Colours come from the
    // quiet ledger: greys for spend categories, the one semantic green for
    // Income, so a fresh account's charts stay ink-and-grey.
    const defaultCategories = [
      { name: 'Income', color: '#2e7d32', icon: 'ArrowDownLeft', isDefault: true, sortOrder: 0 },
      { name: 'Housing', color: '#141414', icon: 'Home', isDefault: true, sortOrder: 1 },
      { name: 'Transportation', color: '#404040', icon: 'Car', isDefault: true, sortOrder: 2 },
      { name: 'Food', color: '#6b6b6b', icon: 'Utensils', isDefault: true, sortOrder: 3 },
      { name: 'Utilities', color: '#8a8a8a', icon: 'Zap', isDefault: true, sortOrder: 4 },
      { name: 'Healthcare', color: '#525252', icon: 'HeartPulse', isDefault: true, sortOrder: 5 },
      { name: 'Entertainment', color: '#737373', icon: 'Gamepad2', isDefault: true, sortOrder: 6 },
      { name: 'Shopping', color: '#9a9a9a', icon: 'ShoppingBag', isDefault: true, sortOrder: 7 },
      { name: 'Personal', color: '#3f3f3f', icon: 'User', isDefault: true, sortOrder: 8 },
      { name: 'Education', color: '#8c8c8c', icon: 'GraduationCap', isDefault: true, sortOrder: 9 },
      { name: 'Savings', color: '#a3a3a3', icon: 'PiggyBank', isDefault: true, sortOrder: 10 },
      { name: 'Other', color: '#b3b3b3', icon: 'MoreHorizontal', isDefault: true, sortOrder: 11 },
    ];

    await prisma.category.createMany({
      data: defaultCategories.map((cat) => ({
        ...cat,
        userId: user.id,
      })),
    });

    return NextResponse.json({ user }, { status: 201 });
  } catch (error) {
    console.error('Registration error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}