import { prisma } from '@/lib/prisma';

/** Apply the user's active rules in priority order to merchant/notes text. */
export async function applyCategorizationRules(
  userId: string,
  transactions: Array<{ merchant?: string | null; notes?: string | null }>
): Promise<Array<{ categoryId: string | null; matched: boolean }>> {
  const rules = await prisma.categorizationRule.findMany({
    where: { userId, isActive: true },
    orderBy: { priority: 'desc' },
  });

  return transactions.map((txn) => {
    for (const rule of rules) {
      const fieldValue = rule.field === 'MERCHANT' ? (txn.merchant || '') : (txn.notes || '');
      let matched = false;

      switch (rule.matchType) {
        case 'CONTAINS':
          matched = fieldValue.toLowerCase().includes(rule.pattern.toLowerCase());
          break;
        case 'EXACT':
          matched = fieldValue.toLowerCase() === rule.pattern.toLowerCase();
          break;
        case 'REGEX':
          try {
            matched = new RegExp(rule.pattern, 'i').test(fieldValue);
          } catch {
            matched = false;
          }
          break;
      }

      if (matched) return { categoryId: rule.categoryId, matched: true };
    }
    return { categoryId: null, matched: false };
  });
}
