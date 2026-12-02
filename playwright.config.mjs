import { defineConfig, devices } from '@playwright/test';

// Uses a system Chromium when CHROMIUM_PATH is set (e.g. sandboxes without Playwright's browser download).
const executablePath = process.env.CHROMIUM_PATH || undefined;
// BASE_URL runs the suite against a deployed copy instead of the local server, e.g.
//   BASE_URL=https://swag-rush.lab.pocs.plural.sh npm test
const baseURL = process.env.BASE_URL || 'http://localhost:4173';

export default defineConfig({
  testDir: 'tests',
  timeout: 60_000,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL,
    launchOptions: { executablePath, args: ['--autoplay-policy=no-user-gesture-required'] },
    viewport: { width: 1280, height: 800 },
  },
  webServer: process.env.BASE_URL ? undefined : { command: 'node tests/serve.mjs 4173', url: 'http://localhost:4173/healthz', reuseExistingServer: !process.env.CI },
  projects: [
    { name: 'desktop', use: { browserName: 'chromium' }, testIgnore: /mobile/ },
    { name: 'mobile', use: { ...devices['Pixel 7'], browserName: 'chromium' }, testMatch: /mobile/ },
  ],
});
