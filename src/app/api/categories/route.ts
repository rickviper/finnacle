import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';

const categorySchema = z.object({
  name: z.string().min(1).max(100),
  icon: z.string().optional().nullable(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#6b6b6b'),
  // The UI sends "" for "no parent category"; normalise it to null.
  parentId: z
    .preprocess((value) => (value === '' ? null : value), z.string().cuid().optional().nullable()),
  isDefault: z.boolean().default(false),
  sortOrder: z.coerce.number().int().default(0),
});

export async function GET(_request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const categories = await prisma.category.findMany({
      where: { userId: session.user.id },
      include: {
        _count: { select: { transactions: true } },
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });

    // Build the complete tree from the flat rows. Fixed-depth Prisma includes
    // leave deeper descendants without a children array and crash the UI.
    type CategoryNode = (typeof categories)[number] & { children: CategoryNode[] };
    const nodes = new Map<string, CategoryNode>();
    for (const category of categories) {
      nodes.set(category.id, { ...category, children: [] });
    }
    for (const category of nodes.values()) {
      if (category.parentId) {
        nodes.get(category.parentId)?.children.push(category);
      }
    }

    return NextResponse.json({ categories: [...nodes.values()] });
  } catch (error) {
    console.error('GET /api/categories error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = categorySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors }, { status: 400 });
    }

    const { name, icon, color, parentId, isDefault, sortOrder } = parsed.data;

    if (parentId) {
      const parent = await prisma.category.findFirst({
        where: { id: parentId, userId: session.user.id },
      });
      if (!parent) {
        return NextResponse.json({ error: 'Parent category not found' }, { status: 404 });
      }
    }

    const existingName = await prisma.category.findFirst({
      where: { userId: session.user.id, name },
    });
    if (existingName) {
      return NextResponse.json({ error: 'Category name already exists' }, { status: 400 });
    }

    const category = await prisma.category.create({
      data: {
        userId: session.user.id,
        name,
        icon,
        color,
        parentId,
        isDefault,
        sortOrder,
      },
      include: { children: true },
    });

    return NextResponse.json({ category }, { status: 201 });
  } catch (error) {
    console.error('POST /api/categories error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}