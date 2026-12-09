import { isPastDate } from '@/lib/dates';
import { eventInputSchema, type EventInput } from '@/schemas/event';

export interface FormValues {
  eventType: string;
  date: string;
  budget: string;
  guests: string;
}
export type FieldName = keyof FormValues;
export type FormErrors = Partial<Record<FieldName, string>>;

export const FIELD_ORDER: readonly FieldName[] = ['eventType', 'date', 'budget', 'guests'];

function isFieldName(key: unknown): key is FieldName {
  return FIELD_ORDER.some((name) => name === key);
}

function toNumber(value: string): number {
  return value.trim() === '' ? Number.NaN : Number(value);
}

/** Validates and parses form input values against the event schema and local current date. */
export function validateForm(
  values: FormValues,
  now: Date,
  tzOffsetMinutes = 0,
): { input: EventInput | null; errors: FormErrors } {
  const result = eventInputSchema.safeParse({
    eventType: values.eventType,
    date: values.date,
    budget: toNumber(values.budget),
    guests: toNumber(values.guests),
  });
  const errors: FormErrors = {};
  if (!result.success) {
    for (const issue of result.error.issues) {
      const key = issue.path[0];
      if (isFieldName(key) && errors[key] === undefined) errors[key] = issue.message;
    }
    return { input: null, errors };
  }
  if (isPastDate(result.data.date, now, tzOffsetMinutes)) {
    return { input: null, errors: { date: 'Pick today or a future date' } };
  }
  return { input: result.data, errors };
}
