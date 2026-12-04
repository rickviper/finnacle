import { prisma } from '@/lib/prisma';

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Find by the normalized, indexed form first. The fallback keeps accounts
 * created before normalization accessible without a data migration.
 */
export async function findUserByEmail(value: string) {
  const email = normalizeEmail(value);
  const direct = await prisma.user.findUnique({ where: { email } });
  if (direct) return direct;

  const candidates = await prisma.user.findMany({
    select: { id: true, email: true },
  });
  const legacy = candidates.find(
    (candidate) => candidate.email.toLowerCase() === email
  );
  return legacy
    ? prisma.user.findUnique({ where: { id: legacy.id } })
    : null;
}
