import { defineConfig, devices } from '@playwright/test';
import { BROWSER } from './tools/browser.mjs';

process.env.BASE = 'https://localhost:8787'; // For tools/friends.mjs. Always a copy of the app on this machine, since these friends leave their groups behind.
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; // That copy has made its own certificate. Safari keeps no sign-in without https, also not here.

export default defineConfig({
  testDir: 'test',
  fullyParallel: true,
  workers: 4, // each test in each browser at the same time
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: 1,
  reporter: 'list',
  use: { ...devices['iPhone 15'], baseURL: process.env.BASE, ignoreHTTPSErrors: true },
  projects: [
    { name: 'Chrome', use: { browserName: 'chromium', launchOptions: { ...BROWSER, args: ['--ignore-certificate-errors'] } } }, // The service worker needs the argument too.
    // The engine that Safari runs on. Only GitHub has it (see deliver.yml), so other machines leave it out.
    ...(process.env.CI ? [{ name: 'Safari', use: { browserName: 'webkit' as const } }] : []),
  ],
  webServer: { command: 'npm run dev -- --local-protocol https', url: process.env.BASE, ignoreHTTPSErrors: true },
});
