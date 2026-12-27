import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  build: {
    // Keep CSS unminified: newer Vite's minifier drops `backdrop-filter` (keeps only
    // the -webkit- version), which removes the blur effects in Chrome.
    cssMinify: false,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        arcftkpm: resolve(import.meta.dirname, 'arcftkpm-lab.html'),
        paris: resolve(import.meta.dirname, 'paris-motor-show.html'),
        parisRecap: resolve(import.meta.dirname, 'paris-motor-show-2026-recap.html'),
      },
    },
  },
});
