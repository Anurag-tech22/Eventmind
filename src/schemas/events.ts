import { z } from 'zod';
import { planSchema, taskKindSchema } from './plan';
import { assignmentSchema, issueSchema } from './review';

const attempt = z.number().int().min(1);

export const agentEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('assignments'),
    provider: z.string(),
    tasks: z.array(assignmentSchema),
  }),
  z.object({ type: z.literal('working'), task: taskKindSchema, attempt }),
  z.object({ type: z.literal('reviewing'), task: taskKindSchema, attempt }),
  z.object({
    type: z.literal('rejected'),
    task: taskKindSchema,
    attempt,
    issues: z.array(issueSchema),
  }),
  z.object({
    type: z.literal('approved'),
    task: taskKindSchema,
    attempt,
    warnings: z.array(issueSchema),
  }),
  z.object({ type: z.literal('exhausted'), task: taskKindSchema, issues: z.array(issueSchema) }),
  z.object({ type: z.literal('cross-check'), issues: z.array(issueSchema) }),
  z.object({
    type: z.literal('done'),
    plan: planSchema,
    status: z.enum(['approved', 'needs-attention']),
    revisions: z.number().int().min(0),
  }),
  z.object({ type: z.literal('error'), message: z.string() }),
]);

export type AgentEvent = z.infer<typeof agentEventSchema>;
