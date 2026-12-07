import {
  ApiErrorSchema,
  SETTING_KEYS,
  SettingChangeResponseSchema,
  SettingListResponseSchema,
  SettingsErrorCode,
  SettingsHistoryResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { settings, settingsHistory } from '../src/db/schema.js';
import { MANAGER_ACCESS_LOCK_SQL } from '../src/managers/manager-accounts.service.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';
import { waitForLockWaiter } from './support/lock-waiter.js';

type Method = 'GET' | 'PUT' | 'DELETE';

describe('the «Настройки» routes', () => {
  const log = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'info', logDestination: log.destination });
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
  });

  // The settings of the application are shared by every file of the run: none stays changed.
  afterEach(async () => {
    await db.delete(settings).where(inArray(settings.key, SETTING_KEYS));
    await db.delete(settingsHistory).where(inArray(settingsHistory.key, SETTING_KEYS));
  });

  afterAll(async () => {
    await app.close();
  });

  const call = (method: Method, url: string, cookie: string | undefined, payload?: object) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: cookie === undefined ? {} : { cookie },
      ...(payload === undefined ? {} : { payload }),
    });
  const put = (key: string, value: unknown, cookie = admin.cookie) =>
    call('PUT', `/settings/${encodeURIComponent(key)}`, cookie, { value });
  const errorOf = (res: { json: () => unknown }) => ApiErrorSchema.parse(res.json());
  const settingOf = async (key: string) => {
    const res = await call('GET', '/settings', admin.cookie);
    return SettingListResponseSchema.parse(res.json()).settings.find((s) => s.key === key);
  };
  const history = async (query = '') =>
    SettingsHistoryResponseSchema.parse(
      (await call('GET', `/settings/history${query}`, admin.cookie)).json(),
    );

  describe('access', () => {
    const routes: [Method, string, object?][] = [
      ['GET', '/settings'],
      ['GET', '/settings/history'],
      ['PUT', '/settings/search.cacheMinutes', { value: 10 }],
      ['DELETE', '/settings/search.cacheMinutes'],
      // Stage 10, part 20: the regular customers are a setting as the others — an administrator's.
      ['PUT', '/settings/whatsapp.regularNumbers', { value: ['996555000004'] }],
    ];

    it.each(routes)('%s %s needs a session', async (method, url, payload) => {
      const res = await call(method, url, undefined, payload);

      expect(res.statusCode).toBe(401);
    });

    it.each(routes)(
      '%s %s is refused to a manager without the admin role',
      async (method, url, payload) => {
        const manager = await signIn(app, { role: 'manager' });

        const res = await call(method, url, manager.cookie, payload);

        expect(res.statusCode).toBe(403);
        expect(errorOf(res).code).toBe('FORBIDDEN');
      },
    );

    it('is refused to an administrator who has not replaced an issued password yet', async () => {
      const fresh = await signIn(app, { role: 'admin', mustChangePassword: true });

      const res = await call('GET', '/settings', fresh.cookie);

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('PASSWORD_CHANGE_REQUIRED');
    });

    it('refuses a change sent from another site', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: '/api/settings/search.cacheMinutes',
        headers: { cookie: admin.cookie, origin: 'https://evil.example' },
        payload: { value: 10 },
      });

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('CROSS_SITE_REQUEST');
      expect((await settingOf('search.cacheMinutes'))?.overridden).toBe(false);
    });

    it.each([
      ['PUT', 'update'],
      ['DELETE', 'reset'],
    ] as const)(
      '%s refuses an administrator demoted while the request is on its way',
      async (method, action) => {
        const key = 'search.cacheMinutes';
        await put(key, 10);
        const demoted = await signIn(app, { role: 'admin' });

        // Another administrator holds the access lock and is taking the role away: the request
        // has passed the role check and waits for the lock, then must see the demotion.
        const other = await app.get<pg.Pool>(DATABASE_POOL).connect();
        let committed = false;
        try {
          await other.query('BEGIN');
          await other.query(MANAGER_ACCESS_LOCK_SQL);
          await other.query(`UPDATE managers SET role = 'manager' WHERE id = $1`, [
            demoted.manager.id,
          ]);

          const pending = call(
            method,
            `/settings/${key}`,
            demoted.cookie,
            method === 'PUT' ? { value: 20 } : undefined,
          );
          await waitForLockWaiter(other);
          await other.query('COMMIT');
          committed = true;
          const res = await pending;

          expect(res.statusCode).toBe(403);
          expect(errorOf(res).code).toBe('FORBIDDEN');
        } finally {
          // Never return a connection to the pool inside a transaction that holds the lock.
          if (!committed) await other.query('ROLLBACK').catch(() => undefined);
          other.release();
        }
        expect(await settingOf(key)).toMatchObject({ value: 10, overridden: true });
        expect((await history()).entries).toHaveLength(1);
        expect(log.entries().findLast((e) => e.msg === 'setting change refused')).toMatchObject({
          actorId: demoted.manager.id,
          key,
          action,
          reason: 'ActorNotAdminError',
        });
      },
    );
  });

  describe('GET /api/settings', () => {
    it('lists every setting with its default, its range and nothing stored', async () => {
      const res = await call('GET', '/settings', admin.cookie);

      expect(res.statusCode).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      const { settings: list } = SettingListResponseSchema.parse(res.json());
      expect(list.map((setting) => setting.key)).toEqual(SETTING_KEYS);
      expect(list[0]).toEqual({
        key: 'search.supplierTimeoutSeconds',
        group: 'search',
        value: 90,
        default: 90,
        overridden: false,
        storedValueIgnored: false,
        input: { kind: 'integer', min: 3, max: 120, unit: 'seconds' },
        updatedAt: null,
        updatedBy: null,
      });
      expect(list.find((setting) => setting.key === 'business.kgsRates')).toMatchObject({
        group: 'business',
        value: {},
        input: { kind: 'rates', currencies: ['USD', 'EUR'] },
      });
    });

    it('shows the default, and says so, for a stored value that no longer passes', async () => {
      await db.insert(settings).values({ key: 'search.cacheMinutes', value: 'soon' });

      expect(await settingOf('search.cacheMinutes')).toMatchObject({
        value: 5,
        overridden: false,
        storedValueIgnored: true,
        updatedAt: expect.any(String) as string,
      });
    });
  });

  describe('PUT /api/settings/:key', () => {
    it('stores a value, shows who stored it, and records the change', async () => {
      const res = await put('business.kgsRates', { USD: 87.45, EUR: 101.2 });

      expect(res.statusCode).toBe(200);
      const { setting, changed } = SettingChangeResponseSchema.parse(res.json());
      expect(changed).toBe(true);
      expect(setting).toMatchObject({
        key: 'business.kgsRates',
        value: { USD: 87.45, EUR: 101.2 },
        default: {},
        overridden: true,
        storedValueIgnored: false,
        updatedBy: admin.manager.name,
      });
      expect(Date.parse(setting.updatedAt!)).toBeGreaterThan(Date.now() - 60_000);
      expect(await settingOf('business.kgsRates')).toEqual(setting);
      expect((await history()).entries).toMatchObject([
        {
          key: 'business.kgsRates',
          oldValue: null,
          newValue: { USD: 87.45, EUR: 101.2 },
          managerName: admin.manager.name,
        },
      ]);
    });

    it('applies a change in this process at once, not within the cache period', async () => {
      const service = app.get(SettingsService);
      await put('whatsapp.allowedNumbers', ['996555000001']);
      expect(await service.get('whatsapp.allowedNumbers')).toEqual(['996555000001']);

      await put('whatsapp.allowedNumbers', []);

      expect(await service.get('whatsapp.allowedNumbers')).toEqual([]);
    });

    it('asks the worker to learn the LIDs of the numbers when the allow-list changes', async () => {
      const contactJobs = async () =>
        (
          await db.execute<{ count: number }>(
            sql`SELECT count(*)::int AS count FROM pgboss.job WHERE name = 'whatsapp.contacts' AND state = 'created'`,
          )
        ).rows[0]!.count;
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'whatsapp.contacts'`);

      await put('search.cacheMinutes', 10);
      expect(await contactJobs()).toBe(0);
      await put('whatsapp.allowedNumbers', ['996555000001']);
      await put('whatsapp.allowedNumbers', ['996555000001', '996555000002']);

      // One job waits at a time, however many changes come.
      expect(await contactJobs()).toBe(1);
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'whatsapp.contacts'`);
    });

    it('asks it too when «Отвечать всем» or its exceptions change (stage 6, part 5)', async () => {
      const contactJobs = async () =>
        (
          await db.execute<{ count: number }>(
            sql`SELECT count(*)::int AS count FROM pgboss.job WHERE name = 'whatsapp.contacts' AND state = 'created'`,
          )
        ).rows[0]!.count;
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'whatsapp.contacts'`);

      await put('whatsapp.excludedNumbers', ['996555000003']);
      expect(await contactJobs()).toBe(1);
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'whatsapp.contacts'`);
      await put('whatsapp.answerAll', true);
      expect(await contactJobs()).toBe(1);
      await put('whatsapp.answerAll', false);
      await put('whatsapp.excludedNumbers', []);
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'whatsapp.contacts'`);
    });

    it('records nothing when the value in force stays the same', async () => {
      const unchanged = await put('search.cacheMinutes', 5);
      await put('search.cacheMinutes', 10);
      const again = await put('search.cacheMinutes', 10);

      expect(SettingChangeResponseSchema.parse(unchanged.json())).toMatchObject({
        changed: false,
        setting: { value: 5, overridden: false },
      });
      expect(SettingChangeResponseSchema.parse(again.json())).toMatchObject({
        changed: false,
        setting: { value: 10, overridden: true },
      });
      expect((await history()).entries).toHaveLength(1);
    });

    it.each([
      ['a number out of range', 'search.cacheMinutes', 61, ['value']],
      ['a fraction', 'search.supplierConcurrency', 1.5, ['value']],
      ['a number as a string', 'search.supplierConcurrency', '2', ['value']],
      ['nothing', 'search.supplierConcurrency', undefined, ['value']],
      ['a currency outside the list', 'business.kgsRates', { GBP: 110 }, ['value']],
      ['a rate with five decimals', 'business.kgsRates', { EUR: 101.27271 }, ['value', 'EUR']],
      // Stage 10, part 59: roubles and tenge are no longer currencies of a rate.
      ['a rate of roubles', 'business.kgsRates', { USD: 87.45, RUB: 1.08 }, ['value']],
      ['a rate of tenge', 'business.kgsRates', { KZT: 0.1727 }, ['value']],
    ])('refuses %s with the issues of the value', async (_name, key, value, path) => {
      const res = await put(key, value);

      expect(res.statusCode).toBe(400);
      const error = errorOf(res);
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.issues?.[0]?.path).toEqual(path);
      expect((await settingOf(key))?.overridden).toBe(false);
      expect((await history()).entries).toEqual([]);
    });

    it.each(['search.unknown', 'toString', '__proto__'])(
      'answers 404 for the key %s',
      async (key) => {
        const res = await put(key, 10);

        expect(res.statusCode).toBe(404);
        expect(errorOf(res).code).toBe(SettingsErrorCode.notFound);
      },
    );

    it('writes two changes made at the same time one after the other', async () => {
      const [first, second] = await Promise.all([
        put('search.offersForAi', 3),
        put('search.offersForAi', 12),
      ]);

      expect([first.statusCode, second.statusCode]).toEqual([200, 200]);
      const entries = (await history()).entries.toReversed();
      expect(entries).toHaveLength(2);
      expect(entries[0]!.oldValue).toBeNull();
      expect(entries[1]!.oldValue).toEqual(entries[0]!.newValue);
      expect((await settingOf('search.offersForAi'))?.value).toEqual(entries[1]!.newValue);
    });
  });

  describe('DELETE /api/settings/:key', () => {
    it('goes back to the default and records that, once', async () => {
      await put('search.maxRequestsPerSearch', 10);

      const reset = await call('DELETE', '/settings/search.maxRequestsPerSearch', admin.cookie);
      const again = await call('DELETE', '/settings/search.maxRequestsPerSearch', admin.cookie);

      expect(reset.statusCode).toBe(200);
      expect(SettingChangeResponseSchema.parse(reset.json())).toEqual({
        changed: true,
        setting: expect.objectContaining({
          value: 80,
          overridden: false,
          updatedAt: null,
          updatedBy: null,
        }) as object,
      });
      expect(SettingChangeResponseSchema.parse(again.json()).changed).toBe(false);
      expect((await history()).entries).toMatchObject([
        { key: 'search.maxRequestsPerSearch', oldValue: 10, newValue: null },
        { key: 'search.maxRequestsPerSearch', oldValue: null, newValue: 10 },
      ]);
    });

    it('answers 404 for an unknown key', async () => {
      const res = await call('DELETE', '/settings/search.unknown', admin.cookie);

      expect(res.statusCode).toBe(404);
      expect(errorOf(res).code).toBe(SettingsErrorCode.notFound);
    });
  });

  describe('GET /api/settings/history', () => {
    it('pages the changes newest first', async () => {
      for (const value of [1, 2, 3]) await put('search.offersForAi', value);

      const first = await history('?limit=2');
      const second = await history(`?limit=2&before=${first.nextBefore}`);

      expect(first.entries.map((entry) => entry.newValue)).toEqual([3, 2]);
      expect(second.entries.map((entry) => entry.newValue)).toEqual([1]);
      expect(second.nextBefore).toBeNull();
    });

    it('refuses a page size out of range', async () => {
      const res = await call('GET', '/settings/history?limit=0', admin.cookie);

      expect(res.statusCode).toBe(400);
      expect(errorOf(res).code).toBe('VALIDATION_FAILED');
    });
  });
});
