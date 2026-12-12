import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: { panel: resolve(__dirname, 'index.html'), options: resolve(__dirname, 'options.html'), background: resolve(__dirname, 'src/background.ts') },
      output: { entryFileNames: (chunk) => chunk.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js' },
    },
  },
  // jsdom's getComputedStyle is slow on shared CI runners; the full-page extraction test took ~15s there.
  test: { environment: 'jsdom', include: ['tests/**/*.test.ts'], testTimeout: 60_000 },
});
