import { defineConfig } from '@playwright/test';

// Isolated ports + fresh in-memory data on every run. Uses the locally installed Chrome
// (set PW_CHANNEL= to use Playwright's bundled Chromium after `npx playwright install chromium`).
const API = 4100, WEB = 5190;
const channel = process.env.PW_CHANNEL ?? 'chrome';
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  use: { actionTimeout: 8_000, baseURL: `http://localhost:${WEB}`, channel: channel || undefined, trace: 'retain-on-failure' },
  webServer: {
    command: `API_PORT=${API} WEB_PORT=${WEB} npx concurrently -k "node server/index.js" "npx vite"`,
    url: `http://localhost:${WEB}/login`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
