import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { withUserWriteLock } from '@/lib/write-lock';
import {
  parseCsv,
  normalizeCsvRow,
  parseFlexibleDate,
  parseFlexibleAmount,
  transactionHash,
} from '@/lib/csv';

/** The advertised upload limit, enforced server-side. */
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** A validated, ready-to-import transaction row. */
interface ImportableRow {
  date: Date;
  merchant: string | null;
  amount: number;
  category: string | null;
  notes: string | null;
  pending: boolean;
  /** Category to use when no rule matches (JSON path only). */
  providedCategoryId?: string | null;
  /** Client-supplied de-duplication key (JSON path only). */
  providedExternalId?: string | null;
  /** Present when the row failed validation, in which case it is skipped. */
  error?: string;
  /** 1-based file row number for error reporting. */
  rowNumber: number;
}

const csvRowSchema = z.object({
  date: z.string().min(1),
  merchant: z.string().optional().nullable(),
  amount: z.number(),
  category: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  pending: z.boolean().default(false),
  /** Optional category to assign when no rule matches. */
  categoryId: z.string().optional().nullable(),
  /** Optional de-duplication key; derived from the row when omitted. */
  externalId: z.string().optional().nullable(),
});

const uploadSchema = z.object({
  accountId: z.string().cuid(),
  transactions: z.array(csvRowSchema).min(1),
});

async function applyCategorizationRules(
  userId: string,
  transactions: Array<{ merchant?: string | null; notes?: string | null }>
): Promise<Array<{ categoryId: string | null; matched: boolean }>> {
  const rules = await prisma.categorizationRule.findMany({
    where: { userId, isActive: true },
    orderBy: { priority: 'desc' },
  });

  return transactions.map(txn => {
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

      if (matched) {
        return { categoryId: rule.categoryId, matched: true };
      }
    }
    return { categoryId: null, matched: false };
  });
}

/**
 * Validate one raw CSV row into an importable transaction.
 *
 * Invalid rows are reported instead of being silently coerced: a malformed
 * amount must not become a $0 transaction, and an unparseable date must not
 * abort the whole file.
 */
function validateRow(raw: {
  rowNumber: number;
  date: string;
  merchant: string;
  amount: string;
  category: string;
  notes: string;
  pending: string;
}): ImportableRow {
  const fail = (error: string): ImportableRow => ({
    date: new Date(NaN),
    merchant: null,
    amount: 0,
    category: null,
    notes: null,
    pending: false,
    error,
    rowNumber: raw.rowNumber,
  });

  const date = parseFlexibleDate(raw.date);
  if (!date) {
    return fail(`Row ${raw.rowNumber}: invalid date "${raw.date || '(empty)'}"`);
  }

  const amount = parseFlexibleAmount(raw.amount);
  if (amount === null) {
    return fail(`Row ${raw.rowNumber}: invalid amount "${raw.amount || '(empty)'}"`);
  }

  return {
    rowNumber: raw.rowNumber,
    date,
    amount,
    merchant: raw.merchant || null,
    category: raw.category || null,
    notes: raw.notes || null,
    pending: raw.pending.toLowerCase() === 'true',
  };
}

/** Shared import pipeline for both the multipart and JSON paths. */
async function runImport(options: {
  userId: string;
  accountId: string;
  rows: ImportableRow[];
  fileName: string | null;
}) {
  const { userId, accountId, rows, fileName } = options;

  const validRows = rows.filter((r): r is ImportableRow & { error?: undefined } => !r.error);
  const errors = rows
    .filter((r) => r.error)
    .map((r) => ({ row: r.rowNumber, message: r.error! }));

  const categorized = await applyCategorizationRules(
    userId,
    validRows.map((r) => ({ merchant: r.merchant, notes: r.notes }))
  );

  // CSV category names are meaningful input, not preview-only text. Resolve
  // them against this user's categories; an explicit JSON categoryId and a
  // matching rule both take precedence over the name.
  const userCategories = await prisma.category.findMany({
    where: { userId },
    select: { id: true, name: true },
  });
  const categoryIdByName = new Map(
    userCategories.map((category) => [category.name.toLowerCase(), category.id])
  );

  // Hashes are computed from normalised values so a re-import in a different
  // date/amount format still dedupes.
  const transactionsWithHash = validRows.map((row, idx) => ({
    ...row,
    categoryId: categorized[idx].matched
      ? categorized[idx].categoryId
      : row.providedCategoryId ??
        (row.category ? categoryIdByName.get(row.category.toLowerCase()) ?? null : null),
    externalId: row.providedExternalId ?? transactionHash(row.date, row.amount, row.merchant),
  }));

  // External ids identify a row within one account, not across the whole
  // ledger. The same bank transaction can legitimately be imported into two
  // different accounts without either one blocking the other.
  const existingHashes = await prisma.transaction.findMany({
    where: {
      userId,
      accountId,
      externalId: { in: transactionsWithHash.map(t => t.externalId) },
    },
    select: { externalId: true },
  });
  const existingHashSet = new Set(existingHashes.map(t => t.externalId));

  // Check the batch itself as well as the database. Without this set, repeated
  // rows in one CSV all pass the database lookup and are inserted together.
  const seenHashSet = new Set<string>();
  const newTransactions = transactionsWithHash.filter((t) => {
    if (existingHashSet.has(t.externalId) || seenHashSet.has(t.externalId)) {
      return false;
    }
    seenHashSet.add(t.externalId);
    return true;
  });
  const duplicates = transactionsWithHash.length - newTransactions.length;

  if (newTransactions.length === 0) {
    await prisma.syncImport.create({
      data: {
        userId,
        accountId,
        fileName,
        imported: 0,
        duplicates,
        status: errors.length > 0 ? 'partial' : 'no new transactions',
      },
    });

    return {
      imported: 0,
      duplicates,
      skipped: errors.length,
      errors,
      message:
        errors.length > 0
          ? `No transactions imported${duplicates > 0 ? ` (${duplicates} duplicates skipped)` : ''}; ${errors.length} row${errors.length === 1 ? '' : 's'} had errors`
          : 'All transactions already exist',
    };
  }

  const result = await prisma.$transaction(async (tx) => {
    const created = await tx.transaction.createMany({
      data: newTransactions.map(t => ({
        userId,
        accountId,
        amount: t.amount,
        date: t.date,
        merchant: t.merchant,
        notes: t.notes,
        categoryId: t.categoryId,
        pending: t.pending,
        externalId: t.externalId,
      })),
    });

    const nonPending = newTransactions.filter(t => !t.pending);
    if (nonPending.length > 0) {
      const balanceChange = nonPending.reduce((sum, t) => sum + t.amount, 0);
      await tx.account.update({
        where: { id: accountId },
        data: { balance: { increment: balanceChange } },
      });
    }

    await tx.syncImport.create({
      data: {
        userId,
        accountId,
        fileName,
        imported: created.count,
        duplicates,
        // Partial success is recorded honestly.
        status: errors.length > 0 ? 'partial' : 'success',
      },
    });

    return created;
  });

  const parts = [`Imported ${result.count} new transactions`];
  if (duplicates > 0) parts.push(`${duplicates} duplicates skipped`);
  if (errors.length > 0) parts.push(`${errors.length} row${errors.length === 1 ? '' : 's'} had errors`);

  return {
    imported: result.count,
    duplicates,
    skipped: errors.length,
    errors,
    message: parts.join(', '),
  };
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const contentType = request.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      // Enforce the advertised 10 MB limit before buffering the body.
      const contentLength = Number(request.headers.get('content-length') ?? '0');
      if (contentLength > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { error: 'File too large. Maximum file size is 10MB.' },
          { status: 413 }
        );
      }

      const formData = await request.formData();
      const file = formData.get('file') as File;
      const accountId = formData.get('accountId') as string;

      if (!file || !accountId) {
        return NextResponse.json({ error: 'File and accountId are required' }, { status: 400 });
      }

      if (file.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { error: 'File too large. Maximum file size is 10MB.' },
          { status: 413 }
        );
      }

      const account = await prisma.account.findFirst({
        where: { id: accountId, userId: session.user.id },
      });
      if (!account) {
        return NextResponse.json({ error: 'Account not found' }, { status: 404 });
      }

      const csvText = await file.text();
      const table = parseCsv(csvText);

      if (table.rows.length === 0) {
        return NextResponse.json(
          { error: 'The file contains no transaction rows' },
          { status: 400 }
        );
      }

      const rows = table.rows.map((_, idx) => validateRow(normalizeCsvRow(table, idx)));

      const result = await withUserWriteLock(session.user.id, () =>
        runImport({
          userId: session.user.id,
          accountId,
          rows,
          fileName: file.name,
        })
      );

      return NextResponse.json(result);
    }

    const body = await request.json();
    const parsed = uploadSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { accountId, transactions } = parsed.data;

    const account = await prisma.account.findFirst({
      where: { id: accountId, userId: session.user.id },
    });
    if (!account) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }

    // A JSON caller chooses category ids directly. They must receive the same
    // ownership check as account ids, otherwise one user's transaction can be
    // attached to another user's category and distort its transaction count.
    const categoryIds = [
      ...new Set(
        transactions
          .map((t) => t.categoryId)
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
      ),
    ];
    if (categoryIds.length > 0) {
      const ownedCategories = await prisma.category.count({
        where: { userId: session.user.id, id: { in: categoryIds } },
      });
      if (ownedCategories !== categoryIds.length) {
        return NextResponse.json({ error: 'Category not found' }, { status: 404 });
      }
    }

    const rows = transactions.map((t, idx) => {
      const date = parseFlexibleDate(t.date);
      if (!date) {
        return {
          rowNumber: idx + 1,
          date: new Date(NaN),
          merchant: t.merchant ?? null,
          amount: 0,
          category: t.category ?? null,
          notes: t.notes ?? null,
          pending: t.pending,
          providedCategoryId: t.categoryId ?? null,
          providedExternalId: t.externalId ?? null,
          error: `Row ${idx + 1}: invalid date "${t.date || '(empty)'}"`,
        } satisfies ImportableRow;
      }
      return {
        rowNumber: idx + 1,
        date,
        amount: t.amount,
        merchant: t.merchant ?? null,
        category: t.category ?? null,
        notes: t.notes ?? null,
        pending: t.pending,
        providedCategoryId: t.categoryId ?? null,
        providedExternalId: t.externalId ?? null,
      } satisfies ImportableRow;
    });

    const result = await withUserWriteLock(session.user.id, () =>
      runImport({
        userId: session.user.id,
        accountId,
        rows,
        fileName: null,
      })
    );

    return NextResponse.json(result);
  } catch (error) {
    console.error('POST /api/sync/import error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
