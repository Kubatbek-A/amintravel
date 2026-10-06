import { existsSync } from 'node:fs';
import path from 'node:path';
import fastifyStatic from '@fastify/static';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

/** The built admin panel, `apps/admin/dist`, found from `src/http` and `dist/http` alike. */
export const DEFAULT_ADMIN_DIST_DIR = path.resolve(import.meta.dirname, '../../../admin/dist');

/** Vite names every bundled file after its content: a changed file is a new URL, cache it for good. */
export const ASSET_CACHE_CONTROL = 'public, max-age=31536000, immutable';
/** index.html names the current bundle: the browser must ask every time whether it changed. */
export const INDEX_CACHE_CONTROL = 'no-cache';
/** Files copied as they are (favicon): no hash in the name, a short cache. */
export const PUBLIC_FILE_CACHE_CONTROL = 'public, max-age=3600';

/**
 * Endings of the files a browser asks for on its own (scripts, styles, images, fonts). A missing
 * one, or anything missing under `/assets/`, is a 404; any other path is a page of the app, even
 * with a dot in it (`/managers/a.b@c.com`).
 */
const FILE_EXTENSIONS = new Set([
  '.js',
  '.mjs',
  '.css',
  '.map',
  '.json',
  '.txt',
  '.xml',
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.avif',
  '.webmanifest',
]);

/** True when the directory holds a built admin panel. */
export function hasAdminBundle(dir: string): boolean {
  return existsSync(path.join(dir, 'index.html'));
}

function cacheControlFor(relativePath: string): string {
  if (relativePath === 'index.html') return INDEX_CACHE_CONTROL;
  if (relativePath.startsWith(`assets${path.sep}`)) return ASSET_CACHE_CONTROL;
  return PUBLIC_FILE_CACHE_CONTROL;
}

/** The path as the router sees it: decoded, without the query, with repeated slashes merged. */
function routedPath(url: string): string {
  const raw = url.split('?', 1)[0] ?? '/';
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    // A malformed escape never reaches a handler (part 1 answers it first); keep the raw path.
  }
  return decoded.replace(/\/{2,}/g, '/');
}

/**
 * Serves the admin panel from the same origin as the API, so the session cookie and the
 * same-origin check need no exceptions.
 *
 * Every file of the bundle gets its own route, registered at start: after rebuilding the panel,
 * restart the web process (a container always starts with its own bundle). Any other GET outside
 * `/api` that does not ask for a file is a page of the single-page app and gets index.html, so a
 * reload or a shared link to `/managers` works. `/api/...` and missing files never fall back to
 * the page: they are a 404 in the API's JSON error shape, and under `/api` still `no-store`.
 */
export async function registerAdminPanel(
  app: NestFastifyApplication,
  dir: string,
  apiPath: string,
): Promise<void> {
  await app.register(fastifyStatic, {
    root: dir,
    prefix: '/',
    wildcard: false,
    index: false,
    // Never a file whose name starts with a dot (a stray `.env` next to the bundle).
    dotfiles: 'ignore',
    // Cache headers are set below per file; the plugin's own max-age would only get in the way.
    cacheControl: false,
    // @fastify/static 10 hands over the Fastify reply, not the raw response.
    setHeaders: (reply, filePath) => {
      reply.header('cache-control', cacheControlFor(path.relative(dir, filePath)));
    },
  });
  app
    .getHttpAdapter()
    .getInstance()
    .get('/*', (request, reply) => {
      const pathname = routedPath(request.url);
      if (`${pathname}/`.startsWith(apiPath)) {
        // The matched route is `/*`, so the API's no-store hook cannot recognise this request.
        reply.header('cache-control', 'no-store');
        return reply.callNotFound();
      }
      if (
        pathname.startsWith('/assets/') ||
        FILE_EXTENSIONS.has(path.extname(pathname).toLowerCase())
      ) {
        return reply.callNotFound();
      }
      return reply.sendFile('index.html');
    });
}
