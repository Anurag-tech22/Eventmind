import { z } from 'zod';
import { isoDateSchema } from './event';

export const TASK_KINDS = ['schedule', 'budget', 'checklist'] as const;
export const taskKindSchema = z.enum(TASK_KINDS);
export type TaskKind = z.infer<typeof taskKindSchema>;

export const SCHEDULE_KINDS = [
  'setup',
  'arrival',
  'program',
  'meal',
  'entertainment',
  'teardown',
] as const;
export const CATEGORIES = [
  'venue',
  'catering',
  'decor',
  'entertainment',
  'logistics',
  'staffing',
  'marketing',
  'contingency',
] as const;
export const OWNER_ROLES = [
  'organizer',
  'finance',
  'vendor-manager',
  'volunteer-lead',
  'venue-contact',
] as const;

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour HH:MM');

export const scheduleItemSchema = z.object({
  start: timeSchema,
  end: timeSchema,
  title: z.string().trim().min(1).max(120),
  kind: z.enum(SCHEDULE_KINDS),
});
export const scheduleSchema = z.object({ items: z.array(scheduleItemSchema).min(3).max(40) });

export const budgetItemSchema = z.object({
  category: z.enum(CATEGORIES),
  amount: z.number().int(),
  note: z.string().trim().max(200),
});
export const budgetSchema = z.object({
  total: z.number().int(),
  items: z.array(budgetItemSchema).min(1).max(20),
});

export const checklistTaskSchema = z.object({
  title: z.string().trim().min(1).max(160),
  owner: z.enum(OWNER_ROLES),
  dueDate: isoDateSchema,
  category: z.enum(CATEGORIES),
});
export const checklistSchema = z.object({ tasks: z.array(checklistTaskSchema).min(3).max(60) });

export const planSchema = z.object({
  schedule: scheduleSchema,
  budget: budgetSchema,
  checklist: checklistSchema,
});

export type ScheduleItem = z.infer<typeof scheduleItemSchema>;
export type Schedule = z.infer<typeof scheduleSchema>;
export type BudgetItem = z.infer<typeof budgetItemSchema>;
export type Budget = z.infer<typeof budgetSchema>;
export type ChecklistTask = z.infer<typeof checklistTaskSchema>;
export type Checklist = z.infer<typeof checklistSchema>;
export type Plan = z.infer<typeof planSchema>;
export type Category = (typeof CATEGORIES)[number];
export type ScheduleKind = (typeof SCHEDULE_KINDS)[number];
