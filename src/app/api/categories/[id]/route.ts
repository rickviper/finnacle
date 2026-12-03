import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';

/** True when parentId is the category itself or one of its descendants. */
async function wouldCreateCycle(
  userId: string,
  categoryId: string,
  parentId: string
): Promise<boolean> {
  const visited = new Set<string>();
  let currentId: string | null = parentId;

  while (currentId) {
    if (currentId === categoryId || visited.has(currentId)) return true;
    visited.add(currentId);
    const parent: { parentId: string | null } | null =
      await prisma.category.findFirst({
        where: { id: currentId, userId },
        select: { parentId: true },
      });
    currentId = parent?.parentId ?? null;
  }

  return false;
}

const categoryUpdateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  icon: z.string().optional().nullable(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  // The UI sends "" for "no parent category"; normalise it to null.
  parentId: z
    .preprocess((value) => (value === '' ? null : value), z.string().cuid().optional().nullable()),
  isDefault: z.boolean().optional(),
  sortOrder: z.coerce.number().int().optional(),
});

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const category = await prisma.category.findFirst({
      where: { id, userId: session.user.id },
      include: { children: { include: { children: true } } },
    });

    if (!category) {
      return NextResponse.json({ error: 'Category not found' }, { status: 404 });
    }

    return NextResponse.json({ category });
  } catch (error) {
    console.error('GET /api/categories/[id] error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();
    const parsed = categoryUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors }, { status: 400 });
    }

    const category = await prisma.category.findFirst({
      where: { id, userId: session.user.id },
    });

    if (!category) {
      return NextResponse.json({ error: 'Category not found' }, { status: 404 });
    }

    if (parsed.data.name && parsed.data.name !== category.name) {
      const existingName = await prisma.category.findFirst({
        where: { userId: session.user.id, name: parsed.data.name, NOT: { id } },
      });
      if (existingName) {
        return NextResponse.json({ error: 'Category name already exists' }, { status: 400 });
      }
    }

    if (parsed.data.parentId) {
      if (parsed.data.parentId === id) {
        return NextResponse.json({ error: 'Category cannot be its own parent' }, { status: 400 });
      }
      const parent = await prisma.category.findFirst({
        where: { id: parsed.data.parentId, userId: session.user.id },
      });
      if (!parent) {
        return NextResponse.json({ error: 'Parent category not found' }, { status: 404 });
      }
      if (await wouldCreateCycle(session.user.id, id, parsed.data.parentId)) {
        return NextResponse.json(
          { error: 'A category cannot be moved below one of its descendants' },
          { status: 400 }
        );
      }
    }

    const updated = await prisma.category.update({
      where: { id },
      data: parsed.data,
      include: { children: true },
    });

    return NextResponse.json({ category: updated });
  } catch (error) {
    console.error('PUT /api/categories/[id] error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const category = await prisma.category.findFirst({
      where: { id, userId: session.user.id },
      include: { children: true, _count: { select: { transactions: true } } },
    });

    if (!category) {
      return NextResponse.json({ error: 'Category not found' }, { status: 404 });
    }

    if (category.isDefault) {
      return NextResponse.json({ error: 'Cannot delete default category' }, { status: 400 });
    }

    if (category.children.length > 0) {
      return NextResponse.json({ error: 'Cannot delete category with subcategories' }, { status: 400 });
    }

    if (category._count.transactions > 0) {
      return NextResponse.json({ error: 'Cannot delete category with transactions' }, { status: 400 });
    }

    await prisma.category.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/categories/[id] error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}