import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { findUserByEmail, normalizeEmail } from '@/lib/email';

const profileSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
});

export async function PUT(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = profileSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { name } = parsed.data;
    const email = normalizeEmail(parsed.data.email);

    // Check if email is already taken by another user
    const existingUser = await findUserByEmail(email);

    if (existingUser && existingUser.id !== session.user.id) {
      return NextResponse.json({ error: 'Email already in use' }, { status: 400 });
    }

    const user = await prisma.user.update({
      where: { id: session.user.id },
      data: { name, email },
      select: { id: true, name: true, email: true, image: true },
    });

    return NextResponse.json({ user });
  } catch (error) {
    console.error('PUT /api/auth/profile error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}