import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Strict CSP for packaged builds only (the dev server needs inline scripts for HMR). */
const csp: Plugin = {
  name: 'modernarch-csp',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: "default-src 'self'; img-src 'self' data: ma-file:; style-src 'self' 'unsafe-inline'",
      },
      injectTo: 'head-prepend',
    },
  ],
};

export default defineConfig({
  root: 'renderer',
  base: './',
  plugins: [react(), csp],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
  server: { port: 5173, strictPort: true },
});
