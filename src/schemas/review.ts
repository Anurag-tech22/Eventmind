import { z } from 'zod';

export const issueSchema = z.object({
  severity: z.enum(['error', 'warning']),
  field: z.string().max(80),
  message: z.string().max(400),
});
export type Issue = z.infer<typeof issueSchema>;

export const critiqueSchema = z.object({ issues: z.array(issueSchema).max(10) });

export const assignmentSchema = z.object({
  id: z.string(),
  kind: z.enum(['schedule', 'budget', 'checklist']),
  assignee: z.literal('workhorse'),
  instructions: z.string().min(1).max(800),
});
export type Assignment = z.infer<typeof assignmentSchema>;

export const breakdownSchema = z.object({
  tasks: z
    .array(
      z.object({
        kind: z.enum(['schedule', 'budget', 'checklist']),
        instructions: z.string().min(1).max(800),
      }),
    )
    .length(3),
});
