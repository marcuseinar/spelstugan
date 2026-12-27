import { execFileSync } from 'node:child_process';
import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'web', include: ['src/{web,shared}/**/*.test.ts'] } },
      {
        plugins: [
          cloudflareTest({
            wrangler: { configPath: './wrangler.jsonc' },
            miniflare: { bindings: { JURISDICTION: '', REPORTS: 'https://spelstugan.test/j/hearsoferror#any-code', PUSH_KEYS: execFileSync('node', ['tools/push-keys.mjs'], { encoding: 'utf8' }) } },
          }),
        ],
        test: { name: 'server', include: ['src/server/**/*.test.ts'] },
      },
    ],
  },
});
