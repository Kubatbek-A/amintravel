import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ApiErrorSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ASSET_CACHE_CONTROL,
  INDEX_CACHE_CONTROL,
  PUBLIC_FILE_CACHE_CONTROL,
} from '../src/http/admin-static.js';
import { createTestApp } from './support/create-test-app.js';

const INDEX_HTML = '<!doctype html><html><body><div id="root"></div></body></html>';
const SCRIPT = 'console.log("admin");'.repeat(10);
const SECRET = 'SUPPLIER_1_API_TOKEN=must-never-be-served';

describe('admin panel served by the web role', () => {
  let app: NestFastifyApplication;
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'amin-admin-dist-'));
    await mkdir(join(dir, 'assets'));
    await writeFile(join(dir, 'index.html'), INDEX_HTML);
    await writeFile(join(dir, 'assets', 'index-Bx3k9f2a.js'), SCRIPT);
    await writeFile(join(dir, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    // Something that must never leave the server, even if it ends up next to the bundle.
    await writeFile(join(dir, '.env'), SECRET);
    app = await createTestApp({ adminDistDir: dir });
  });

  afterAll(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('serves the page at the root, never cached without asking, with a content security policy', async () => {
    const res = await app.inject({ method: 'GET', url: '/' });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.body).toBe(INDEX_HTML);
    expect(res.headers['cache-control']).toBe(INDEX_CACHE_CONTROL);
    expect(res.headers['content-security-policy']).toContain("script-src 'self'");
    // The photos of the hotels of the search are the suppliers' (stage 10, part 45).
    expect(res.headers['content-security-policy']).toContain("img-src 'self' data: https:");
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
  });

  it.each(['/managers', '/login', '/settings/history?page=2', '/managers/a.b@c.com'])(
    'serves the page for a client-side route (%s), so a reload or a shared link works',
    async (url) => {
      const res = await app.inject({ method: 'GET', url });

      expect(res.statusCode).toBe(200);
      expect(res.body).toBe(INDEX_HTML);
      expect(res.headers['cache-control']).toBe(INDEX_CACHE_CONTROL);
    },
  );

  it('serves a bundled file with a cache for good: its name changes with its content', async () => {
    const res = await app.inject({ method: 'GET', url: '/assets/index-Bx3k9f2a.js' });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('javascript');
    expect(res.body).toBe(SCRIPT);
    expect(res.headers['cache-control']).toBe(ASSET_CACHE_CONTROL);
  });

  it('serves a public file with a short cache', async () => {
    const res = await app.inject({ method: 'GET', url: '/favicon.svg' });

    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe(PUBLIC_FILE_CACHE_CONTROL);
  });

  it.each([
    '/assets/missing.js',
    '/assets/font.woff2',
    '/assets/anything',
    '/robots.txt',
    '/logo.avif',
  ])('answers a missing file (%s) with a JSON 404, never with the page', async (url) => {
    const res = await app.inject({ method: 'GET', url });

    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toContain('application/json');
    expect(ApiErrorSchema.parse(res.json())).toMatchObject({ code: 'NOT_FOUND' });
  });

  it.each(['/api/unknown', '/api', '/%61pi/unknown', '//api/x'])(
    'answers an unknown API path (%s) with a JSON 404 that is not cached',
    async (url) => {
      const res = await app.inject({ method: 'GET', url });

      expect(res.statusCode).toBe(404);
      expect(res.headers['content-type']).toContain('application/json');
      expect(ApiErrorSchema.parse(res.json())).toMatchObject({ code: 'NOT_FOUND' });
      expect(res.headers['cache-control']).toBe('no-store');
    },
  );

  it('keeps the API as it was: JSON, never cached', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('answers HEAD for the page', async () => {
    const res = await app.inject({ method: 'HEAD', url: '/managers' });

    expect(res.statusCode).toBe(200);
  });

  it('passes a range it cannot satisfy on to the client as 416, not as a server error', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/assets/index-Bx3k9f2a.js',
      headers: { range: 'bytes=100000-200000' },
    });

    expect(res.statusCode).toBe(416);
  });

  it('passes a failed precondition on to the client as 412, not as a server error', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/assets/index-Bx3k9f2a.js',
      headers: { 'if-match': '"not-the-current-etag"' },
    });

    expect(res.statusCode).toBe(412);
  });

  it.each([
    '/.env',
    '/assets/../.env',
    '/%2e%2e/%2e%2e/etc/passwd',
    '/assets/..%2f..%2findex.html',
  ])('never serves a file outside the bundle or a hidden one (%s)', async (url) => {
    const res = await app.inject({ method: 'GET', url });

    expect([200, 404]).toContain(res.statusCode);
    expect(res.body).not.toContain('root:');
    expect(res.body).not.toContain('must-never-be-served');
    if (res.statusCode === 200) expect(res.body).toBe(INDEX_HTML);
  });
});
