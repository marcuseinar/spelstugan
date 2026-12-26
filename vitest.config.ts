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
            miniflare: { bindings: { JURISDICTION: '' } },
          }),
        ],
        test: { name: 'server', include: ['src/server/**/*.test.ts'] },
      },
    ],
  },
});
