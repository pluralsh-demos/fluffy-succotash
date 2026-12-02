import { defineConfig, devices } from '@playwright/test';

// Uses a system Chromium when CHROMIUM_PATH is set (e.g. sandboxes without Playwright's browser download).
const executablePath = process.env.CHROMIUM_PATH || undefined;

export default defineConfig({
  testDir: 'tests',
  timeout: 60_000,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    launchOptions: { executablePath, args: ['--autoplay-policy=no-user-gesture-required'] },
    viewport: { width: 1280, height: 800 },
  },
  webServer: { command: 'node tests/serve.mjs 4173', url: 'http://localhost:4173/healthz', reuseExistingServer: !process.env.CI },
  projects: [
    { name: 'desktop', use: { browserName: 'chromium' }, testIgnore: /mobile/ },
    { name: 'mobile', use: { ...devices['Pixel 7'], browserName: 'chromium' }, testMatch: /mobile/ },
  ],
});
