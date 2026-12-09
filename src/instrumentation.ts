/** Validates environment variables once at server start. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { loadEnv } = await import('./lib/env');
    loadEnv();
  }
}
