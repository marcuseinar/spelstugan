import { defineConfig, devices } from '@playwright/test';
import { BROWSER } from './tools/browser.mjs';

process.env.BASE = 'http://localhost:8787'; // For tools/friends.mjs. Always a copy of the app on this machine, since these friends leave their groups behind.

export default defineConfig({
  testDir: 'test',
  fullyParallel: true,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: 1,
  reporter: 'list',
  use: { ...devices['iPhone 15'], browserName: 'chromium', launchOptions: BROWSER, baseURL: process.env.BASE },
  webServer: { command: 'npm run dev', url: process.env.BASE },
});
