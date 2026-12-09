import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'node',
    testTimeout: 15_000,
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'text', 'html'],
      include: [
        'src/agents/**',
        'src/validators/**',
        'src/schemas/**',
        'src/llm/**',
        'src/lib/**',
        'src/hooks/**',
        'src/components/**',
        'src/app/**',
      ],
      exclude: ['**/*.test.*', 'src/app/layout.tsx', 'src/app/page.tsx', 'src/styles/**'],
      thresholds: { lines: 90, branches: 90, functions: 90, statements: 90 },
    },
  },
});
