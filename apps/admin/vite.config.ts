import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defaultClientConditions, defineConfig, type Plugin } from 'vite';

/**
 * Where `pnpm dev` runs the API (apps/api, PORT=3000); `ADMIN_API_TARGET` points the panel at
 * another one — the API of the seeded database (README, «Админка: просмотр с данными»).
 */
const API_ORIGIN = process.env.ADMIN_API_TARGET ?? 'http://127.0.0.1:3000';

const ZOD_SETUP = fileURLToPath(new URL('./src/zod-setup.ts', import.meta.url));

/**
 * Sends every `import ... from 'zod'` to src/zod-setup.ts, which sets zod to jitless and re-exports
 * it, so the setting runs before any module that builds a schema: a module always runs after its
 * imports, whichever chunks the build puts them in. The API keeps zod's default. Other zod entry
 * points (`zod/v4`, `zod/mini`) would get past the setting and stop the build.
 */
function zodJitless(): Plugin {
  return {
    name: 'amin:zod-jitless',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source !== 'zod' && !source.startsWith('zod/')) return null;
      const fromZod = importer !== undefined && /[\\/]node_modules[\\/]zod[\\/]/.test(importer);
      if (importer === ZOD_SETUP || fromZod) return null;
      if (source !== 'zod')
        this.error(`import from 'zod' instead of '${source}' (src/zod-setup.ts)`);
      return ZOD_SETUP;
    },
  };
}

export default defineConfig({
  plugins: [zodJitless(), react()],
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
      // `ws`: the live updates of the panel (`/api/events`) go through the same proxy.
      '/api': { target: API_ORIGIN, changeOrigin: false, ws: true },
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
