import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';

export async function DELETE(_request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Delete all user data in a transaction
    await prisma.$transaction(async (tx) => {
      // Delete transactions
      await tx.transaction.deleteMany({ where: { userId: session.user.id } });
      // Delete budgets
      await tx.budget.deleteMany({ where: { userId: session.user.id } });
      // Delete categorization rules
      await tx.categorizationRule.deleteMany({ where: { userId: session.user.id } });
      // Delete categories
      await tx.category.deleteMany({ where: { userId: session.user.id } });
      // Delete accounts
      await tx.account.deleteMany({ where: { userId: session.user.id } });
      // Delete user
      await tx.user.delete({ where: { id: session.user.id } });
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/auth/account error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}