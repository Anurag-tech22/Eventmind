import { z } from 'zod';

export const LIMITS = { maxGuests: 5000, minBudget: 1000, maxBudget: 100_000_000 } as const;

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a valid date')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, 'Choose a valid date');

export const eventInputSchema = z.object({
  eventType: z
    .string()
    .trim()
    .min(2, 'Enter at least 2 characters')
    .max(60, 'Keep it under 60 characters')
    .regex(/^[\p{L}\p{N} &'’,.\-/]+$/u, 'Use letters, numbers and basic punctuation only'),
  date: isoDateSchema,
  budget: z
    .number({ error: 'Enter a number' })
    .int('Use whole rupees')
    .min(LIMITS.minBudget, 'Minimum budget is ₹1,000')
    .max(LIMITS.maxBudget, 'Maximum budget is ₹10,00,00,000'),
  guests: z
    .number({ error: 'Enter a number' })
    .int('Use a whole number')
    .min(1, 'At least 1 guest')
    .max(LIMITS.maxGuests, `Maximum is ${LIMITS.maxGuests} guests`),
});

export const planRequestSchema = eventInputSchema.extend({
  tzOffsetMinutes: z.number().int().min(-840).max(840).optional(),
});

export type EventInput = z.infer<typeof eventInputSchema>;
export type PlanRequest = z.infer<typeof planRequestSchema>;
