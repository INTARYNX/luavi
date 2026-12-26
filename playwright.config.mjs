import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30000,
  workers: 2,
  reporter: 'line',
  use: { baseURL: 'http://localhost:8199', channel: process.env.CI ? undefined : 'msedge', serviceWorkers: 'block' },
  webServer: {
    command: 'node scripts/serve.mjs site 8199',
    url: 'http://localhost:8199/app/index.html',
    reuseExistingServer: false
  }
});
