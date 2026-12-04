import { defineConfig, devices } from '@playwright/test';

/**
 * The test server runs on its own port so it never collides with a dev
 * server (or another project) on 3000.
 */
const TEST_PORT = Number(process.env.PORT ?? 3100);
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 1,
  // Six or more workers can reset connections against the single SQLite-backed
  // test server. Three keeps the full suite parallel without overloading it.
  workers: process.env.CI ? 1 : 3,
  // The suite runs against a production build and a shared SQLite database,
  // so parallel workers need more headroom than the 30s default.
  timeout: 60000,
  reporter: 'html',
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
  },
  webServer: {
    // Always rebuild so the served bundle matches the current source.
    // reuseExistingServer must stay false: a server left over from an earlier
    // run keeps serving the previous build's chunks, which silently tests
    // stale code.
    command: `npm run build && npm run start -- -p ${TEST_PORT}`,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 300000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
