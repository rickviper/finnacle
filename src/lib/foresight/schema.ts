import { z } from 'zod';
import { isValidDateOnly } from '../dates';

const id = z.string().min(1).max(100);
const amount = z.number().min(-1_000_000_000_000).max(1_000_000_000_000);
const positiveAmount = z.number().positive().max(1_000_000_000_000);
const monthIndex = z.number().int().min(0).max(35);
const merchant = z.string().trim().min(1).max(200);
const frequency = z.enum(['WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY']);
const targetDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isValidDateOnly, 'Enter a real calendar date')
  .nullable();

export const scenarioOverrideSchema = z.discriminatedUnion('type', [
  z.object({
    id,
    type: z.literal('oneOff'),
    accountId: id,
    categoryId: id.nullish(),
    merchant,
    amount,
    monthIndex,
  }),
  z.object({
    id,
    type: z.literal('newRecurring'),
    accountId: id,
    categoryId: id.nullish(),
    merchant,
    amount,
    frequency,
    startMonthIndex: monthIndex,
  }),
  z.object({
    id,
    type: z.literal('recurringOverride'),
    ruleId: id,
    amount: amount.optional(),
    isActive: z.boolean().optional(),
  }),
  z.object({
    id,
    type: z.literal('budgetOverride'),
    categoryId: id,
    amount: positiveAmount,
  }),
  z.object({
    id,
    type: z.literal('goalContribution'),
    goalId: id,
    sourceAccountId: id,
    monthlyAmount: positiveAmount,
    startMonthIndex: monthIndex,
  }),
  z.object({
    id,
    type: z.literal('goalOverride'),
    goalId: id,
    targetAmount: positiveAmount.optional(),
    targetDate: targetDate.optional(),
  }),
]);

export const scenarioOverridesSchema = z
  .array(scenarioOverrideSchema)
  .max(200)
  .superRefine((overrides, ctx) => {
    const ids = new Set<string>();
    for (const override of overrides) {
      if (ids.has(override.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate override id: ${override.id}`,
          path: ['overrides'],
        });
        return;
      }
      ids.add(override.id);
    }
  });
export const horizonMonthsSchema = z.number().int().min(1).max(36);

export const scenarioInputSchema = z.object({
  name: z.string().trim().min(1).max(100),
  horizonMonths: horizonMonthsSchema.default(12),
  overrides: scenarioOverridesSchema.default([]),
});
