import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), homeScreenPage()],
  build: {
    assetsInlineLimit: 0, // Files stay files: our security headers refuse anything inlined.
    license: { fileName: 'licences-code.txt' }, // The licences of all packages that end up in the app. Those of pictures and sounds are in public/licences.txt.
  },
  define: { 'import.meta.env.APP_VERSION': JSON.stringify(execFileSync('git', ['log', '-1', '--format=%h: %s'], { encoding: 'utf8' }).trim()) },
});

/**
 * The same app at /home, but with a manifest that names no start address. An iPhone then saves
 * the address of the page itself, which is how someone's sign-in gets into the new icon.
 */
function homeScreenPage(): Plugin {
  return {
    name: 'home-screen-page',
    enforce: 'post',
    generateBundle(_, bundle) {
      const page = bundle['index.html'];
      if (page?.type !== 'asset') throw new Error('There is no index.html to copy.');
      const { start_url: _start, ...manifest } = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
      this.emitFile({ type: 'asset', fileName: 'home.html', source: String(page.source).replace('/manifest.webmanifest', '/home.webmanifest') });
      this.emitFile({ type: 'asset', fileName: 'home.webmanifest', source: JSON.stringify(manifest) });
    },
  };
}
