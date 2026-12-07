import { defineConfig } from '@playwright/test';

/**
 * Browser checks of the built panel served by the built API. They need a running server and an
 * account, so `pnpm check` does not run them: the scenario in the README (and CI, part 7) starts
 * both and passes E2E_BASE_URL, E2E_USERNAME and E2E_PASSWORD.
 */
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  timeout: 30_000,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3100',
    // The Chrome installed on the machine: nothing to download.
    channel: 'chrome',
    headless: true,
    locale: 'ru-RU',
    // The local production stack (deploy/compose.yaml on localhost) serves Caddy's own test
    // certificate; only that check sets this. Never for a real domain.
    ignoreHTTPSErrors: process.env.E2E_IGNORE_HTTPS_ERRORS === '1',
  },
});
