import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // Files stay files: our security headers refuse anything inlined.
  build: { assetsInlineLimit: 0 },
});
