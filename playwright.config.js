import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:4173', channel: process.env.PICC_TEST_CHANNEL || 'msedge', serviceWorkers: 'block', viewport: { width: 390, height: 844 } },
  webServer: [
    { command: 'node tests/static-server.js', url: 'http://127.0.0.1:4173', reuseExistingServer: false },
    { command: 'npx wrangler dev --ip 127.0.0.1 --port 8787 --local', url: 'http://127.0.0.1:8787/v1/health', reuseExistingServer: false, timeout: 60000 }
  ]
});
