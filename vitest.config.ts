import { execFileSync } from 'node:child_process';
import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

/** Runs tests inside a server that starts from this file. */
const server = (main: string) =>
  cloudflareTest({
    main,
    wrangler: { configPath: './wrangler.jsonc' },
    miniflare: { bindings: { JURISDICTION: '', REPORTS: 'https://spelstugan.test/j/hearsoferror#any-code', PUSH_KEYS: execFileSync('node', ['tools/push-keys.mjs'], { encoding: 'utf8' }) } },
  });

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'web', include: ['src/{web,shared}/**/*.test.ts'] } },
      { plugins: [server('./src/server/index.ts')], test: { name: 'server', include: ['src/server/**/*.test.ts'], exclude: ['**/test-app.test.ts'] } },
      { plugins: [server('./src/server/test-app.ts')], test: { name: 'test app', include: ['src/server/test-app.test.ts'] } },
    ],
  },
});
