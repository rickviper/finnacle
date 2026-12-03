import { z } from 'zod';
import { isValidDateOnly } from '@/lib/dates';

/**
 * Validation shared by the goals API and the goal form.
 *
 * `targetAmount` arrives from the form as a number (converted at the input
 * boundary) and from the API as JSON, so it is a plain `z.number()` rather
 * than a coerced string.
 */
export const goalSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  targetAmount: z.number().positive('Target must be greater than zero'),
  accountId: z.string().min(1, 'Choose a funding account'),
  /**
   * Date-only input from `<input type="date">`, empty string when untouched,
   * and `null` from the form's submit payload (the API receives null for "no
   * deadline"). All three mean the same thing, so all three validate.
   */
  targetDate: z
    .union([
      z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a date as YYYY-MM-DD')
        .refine(isValidDateOnly, 'Enter a real calendar date'),
      z.literal(''),
      z.null(),
    ])
    .optional(),
  notes: z.string().max(500).nullable().optional(),
});

export type GoalFormValues = z.infer<typeof goalSchema>;
