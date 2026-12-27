import { existsSync } from 'node:fs';

const CLAUDES = '/opt/pw-browsers/chromium';

/** The browser that is already here, so that Playwright doesn't fetch one of its own: Chrome, or what Claude's cloud sessions have. */
export const BROWSER = existsSync(CLAUDES) ? { executablePath: CLAUDES } : { channel: 'chrome' };
