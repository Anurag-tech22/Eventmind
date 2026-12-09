import { z } from 'zod';

const envSchema = z.object({
  GEMINI_API_KEY: z.string().trim().min(10, 'GEMINI_API_KEY looks too short').optional(),
  GEMINI_MODEL: z.string().trim().min(1).default('gemini-3.5-flash-lite'),
});

export type Env = z.infer<typeof envSchema>;

function blankToUndefined(value: string | undefined): string | undefined {
  return value === undefined || value.trim() === '' ? undefined : value;
}

/** Validates environment variables. Throws a descriptive error when invalid. */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const parsed = envSchema.safeParse({
    GEMINI_API_KEY: blankToUndefined(source.GEMINI_API_KEY),
    GEMINI_MODEL: blankToUndefined(source.GEMINI_MODEL),
  });
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => issue.message).join('; ');
    throw new Error(`Invalid environment: ${details}`);
  }
  return parsed.data;
}
