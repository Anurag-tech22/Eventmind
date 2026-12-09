import { defineConfig } from '@playwright/test';

const isCi = process.env.CI !== undefined;
const port = process.env.PLAYWRIGHT_PORT ?? '3100';
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  retries: isCi ? 1 : 0,
  use: { baseURL },
  webServer: {
    command: `npx next ${isCi ? 'start' : 'dev'} -p ${port}`,
    url: baseURL,
    reuseExistingServer: !isCi,
    timeout: 120_000,
  },
});
