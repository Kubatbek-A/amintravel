import react from '@vitejs/plugin-react';
import { defaultClientConditions, defineConfig } from 'vite';

/** Where `pnpm dev` runs the API (apps/api, PORT=3000). */
const API_ORIGIN = 'http://127.0.0.1:3000';

export default defineConfig({
  plugins: [react()],
  resolve: {
    // @amin/contracts is read from its TypeScript source: no build of it is needed first.
    conditions: ['@amin/source', ...defaultClientConditions],
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      // The panel and the API look like one site to the browser, as they do in production: the
      // session cookie and the same-origin check need nothing extra. `changeOrigin: false` keeps
      // the browser's Host, which the API compares with Origin.
      '/api': { target: API_ORIGIN, changeOrigin: false },
    },
  },
  build: {
    // Hashed bundles go to dist/assets: the API caches that folder for good.
    assetsDir: 'assets',
    // No source maps in the bundle: the API would serve them to anyone, with the full source and
    // its comments. Turn on locally (`--sourcemap`) when debugging a build.
    sourcemap: false,
    // The sections are separate files loaded when first opened (app.tsx); the main file — React,
    // Mantine, sign-in and the frame — stays under this limit, and the build warns past it.
    chunkSizeWarningLimit: 1024,
  },
});
