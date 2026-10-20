import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { settings } from '../src/db/schema.js';
import { PRIVACY_CSP } from '../src/privacy/privacy-page.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { createTestApp } from './support/create-test-app.js';

/**
 * `GET /privacy` (stage 6, part 4): the page of the privacy policy, public, outside `/api`, before
 * the pages of the admin panel, with the agency's details of the settings.
 */
describe('the page of the privacy policy over HTTP', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let adminDir: string;

  beforeAll(async () => {
    adminDir = await mkdtemp(join(tmpdir(), 'amin-privacy-admin-'));
    await writeFile(join(adminDir, 'index.html'), '<!doctype html><title>admin</title>');
    app = await createTestApp({ adminDistDir: adminDir });
    db = app.get<Db>(DATABASE);
  });

  afterAll(async () => {
    await db.delete(settings).where(eq(settings.key, 'storage.privacyOperator'));
    await app.close();
    await rm(adminDir, { recursive: true, force: true });
  });

  it('is open without a session, as HTML that loads nothing from anywhere', async () => {
    const res = await app.inject({ method: 'GET', url: '/privacy' });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(res.headers['content-security-policy']).toBe(PRIVACY_CSP);
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.body).toContain('Политика конфиденциальности');
    expect(res.body).toContain('Купуялуулук саясаты');
    expect(res.body).not.toContain('<title>admin</title>');
    expect((await app.inject({ method: 'GET', url: '/api/privacy' })).statusCode).toBe(404);
  });

  it('names the agency by the details an administrator gave', async () => {
    await db
      .insert(settings)
      .values({
        key: 'storage.privacyOperator',
        value: { name: 'ОсОО «Тур»', address: 'Бишкек', contact: 'tur@example.com' },
      })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value: { name: 'ОсОО «Тур»', address: 'Бишкек', contact: 'tur@example.com' } },
      });
    app.get(SettingsService).invalidate();

    const res = await app.inject({ method: 'GET', url: '/privacy' });

    expect(res.body).toContain('<strong>ОсОО «Тур»</strong>, Бишкек.');
    expect(res.body).toContain('Вопросы о данных: tur@example.com.');
  });
});
