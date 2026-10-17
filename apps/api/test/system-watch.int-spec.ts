import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { asc } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { customers, systemAlerts } from '../src/db/schema.js';
import { ensureQueuesAt } from '../src/queue/pg-boss.js';
import { MonitorPinger } from '../src/system/monitor-pinger.js';
import { SystemAlertsStore } from '../src/system/system-alerts-store.js';
import { SystemReadings } from '../src/system/system-readings.js';
import { SystemWatch } from '../src/system/system-watch.js';
import type { SystemWatchOptions } from '../src/system/system-watch-options.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { settingsStub } from './support/worker-test-module.js';

const KEY = 'pingkey_0123456789';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const T0 = Date.now();
const minute = (n: number) => new Date(T0 + n * MINUTE);
const NAME = 'Айгуль Асанова';
const PHONE = '996700000001';

/** A ping the fake monitor got. */
interface Ping {
  path: string;
  body: string;
}

/**
 * The job system.watch (stage 6, part 2) over a database of its own: the hysteresis of an alert
 * from its first finding to its end, one row per alert, the panel from outside (three and two),
 * and the pings of the fake monitor — the heartbeat every minute, an area failing while its alert
 * is open, kinds and codes only; none without a key.
 */
describe('system.watch', () => {
  const created: string[] = [];
  const pings: Ping[] = [];
  const lines: Record<string, unknown>[] = [];
  const record = (fields: Record<string, unknown>, msg: string) => lines.push({ ...fields, msg });
  const logger = { info: record, warn: record, debug: record } as unknown as PinoLogger;
  let pool: pg.Pool;
  let db: Db;
  let dir: string;
  let statusFile: string;
  let monitor: Server;
  let site: Server;
  let monitorBase: string;
  let publicUrl: string;
  let answer = 200;
  let freePercent = 50;
  let diskFails = false;

  const listen = async (server: Server) => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  };
  const backups = (backupHoursAgo: number) =>
    writeFileSync(
      statusFile,
      JSON.stringify({
        version: 1,
        backup: {
          outcome: 'ok',
          target: 'local',
          lastOkAt: new Date(T0 - backupHoursAgo * HOUR).toISOString(),
          error: null,
        },
        check: {
          outcome: 'ok',
          target: 'local',
          lastOkAt: new Date(T0 - 24 * HOUR).toISOString(),
          error: null,
        },
      }),
    );
  const watch = (overrides: Partial<SystemWatchOptions> = {}) => {
    const options: SystemWatchOptions = {
      whatsapp: false,
      suppliers: [],
      mediaDir: dir,
      backupStatusFile: statusFile,
      publicUrl,
      pingKey: new Secret(KEY),
      pingBaseUrl: monitorBase,
      statfs: () =>
        diskFails
          ? Promise.reject(new Error(`no disk at ${dir}`))
          : Promise.resolve({ bavail: freePercent * 1_000_000, bsize: 4096, blocks: 100_000_000 }),
      ...overrides,
    };
    return new SystemWatch(
      new SystemAlertsStore(db),
      new SystemReadings(db, settingsStub({}), options, logger),
      new MonitorPinger(options, logger),
      logger,
    );
  };
  const rows = () =>
    db
      .select({ kind: systemAlerts.kind, status: systemAlerts.status, code: systemAlerts.code })
      .from(systemAlerts)
      .orderBy(asc(systemAlerts.openedAt));

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    await ensureQueuesAt(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 4 });
    db = createDb(pool);
    await db.insert(customers).values({ name: NAME, phone: PHONE });
    dir = mkdtempSync(join(tmpdir(), 'amin-watch-'));
    statusFile = join(dir, 'backups.json');
    monitor = createServer((request, response) => {
      let body = '';
      request.setEncoding('utf8');
      request.on('data', (chunk: string) => (body += chunk));
      request.on('end', () => {
        pings.push({ path: request.url ?? '', body });
        response.end('OK');
      });
    });
    monitorBase = await listen(monitor);
    site = createServer((_request, response) => {
      response.statusCode = answer;
      response.end('{}');
    });
    publicUrl = `${await listen(site)}/api/health/ready`;
  });

  beforeEach(async () => {
    await db.delete(systemAlerts);
    backups(2);
    answer = 200;
    freePercent = 50;
    diskFails = false;
    pings.length = 0;
    lines.length = 0;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => monitor.close(() => resolve()));
    await new Promise<void>((resolve) => site.close(() => resolve()));
    rmSync(dir, { recursive: true, force: true });
    await pool.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('opens an alert after two checks that find it, keeps one row, closes it after three clean ones', async () => {
    const w = watch();
    backups(30);

    expect(await w.run(minute(0))).toEqual({ open: 0, opened: 0, resolved: 0, unread: 0 });
    expect(await rows()).toEqual([]);
    expect(await w.run(minute(1))).toMatchObject({ open: 1, opened: 1 });
    expect(await w.run(minute(2))).toMatchObject({ open: 1, opened: 0 });
    expect(await rows()).toEqual([{ kind: 'backup_stale', status: 'open', code: 'stale' }]);

    backups(0);
    await w.run(minute(3));
    await w.run(minute(4));
    expect(await rows()).toEqual([{ kind: 'backup_stale', status: 'open', code: 'stale' }]);
    expect(await w.run(minute(5))).toMatchObject({ open: 0, resolved: 1 });
    expect(await rows()).toEqual([{ kind: 'backup_stale', status: 'resolved', code: 'stale' }]);
    expect(lines.filter((line) => line['msg'] !== undefined).map((line) => line['msg'])).toEqual([
      'system alert opened',
      'system alert resolved',
    ]);
    expect(lines[0]).toMatchObject({ kind: 'backup_stale', code: 'stale', value: 30 });
  });

  it('the panel from outside: three misses open it, two answers close it', async () => {
    const w = watch();
    answer = 503;

    await w.run(minute(0));
    await w.run(minute(1));
    expect(await rows()).toEqual([]);
    await w.run(minute(2));
    expect(await rows()).toEqual([{ kind: 'public_down', status: 'open', code: 'http_503' }]);

    answer = 200;
    await w.run(minute(3));
    expect(await rows()).toEqual([{ kind: 'public_down', status: 'open', code: 'http_503' }]);
    await w.run(minute(4));
    expect(await rows()).toEqual([{ kind: 'public_down', status: 'resolved', code: 'http_503' }]);
  });

  it('pings the heartbeat every minute and an area while its alert is open: kinds and codes, nothing of a customer', async () => {
    const w = watch();
    freePercent = 10;

    await w.run(minute(0));
    expect(pings.map((ping) => ping.path).sort()).toEqual(
      [
        'amin-disk',
        'amin-heartbeat',
        'amin-openai',
        'amin-public',
        'amin-queue',
        'amin-suppliers',
        'amin-whatsapp',
      ].map((slug) => `/${KEY}/${slug}`),
    );
    expect(pings.find((ping) => ping.path.endsWith('/amin-heartbeat'))?.body).toBe('open 0');

    pings.length = 0;
    await w.run(minute(1));
    expect(pings).toEqual(
      expect.arrayContaining([
        { path: `/${KEY}/amin-heartbeat`, body: 'open 1' },
        { path: `/${KEY}/amin-disk/fail`, body: 'disk_low -' },
      ]),
    );
    expect(pings).toHaveLength(2);

    pings.length = 0;
    await w.run(minute(2));
    expect(pings).toEqual([{ path: `/${KEY}/amin-heartbeat`, body: 'open 1' }]);

    pings.length = 0;
    await w.run(minute(12));
    expect(pings).toHaveLength(7);
    expect(pings.some((ping) => ping.path.includes('amin-backup'))).toBe(false);

    for (const ping of pings) {
      for (const line of ping.body.split('\n')) {
        expect(line).toMatch(/^(ok|open \d+|[a-z_]+ ([a-z0-9_.:+-]+|-))$/);
      }
    }
    const told = JSON.stringify({ pings, lines, rows: await rows() });
    expect(told).not.toContain(NAME);
    expect(told).not.toContain(PHONE);
  });

  it('sends nothing to the monitor without a key, and opens the alert all the same', async () => {
    const w = watch({ pingKey: undefined });
    freePercent = 10;

    await w.run(minute(0));
    await w.run(minute(1));

    expect(pings).toEqual([]);
    expect(await rows()).toEqual([{ kind: 'disk_low', status: 'open', code: null }]);
  });

  it('leaves an alert as it is while its group cannot be read', async () => {
    const w = watch({ pingKey: undefined });
    freePercent = 10;
    await w.run(minute(0));
    await w.run(minute(1));

    diskFails = true;
    for (const n of [2, 3, 4, 5]) {
      expect(await w.run(minute(n))).toMatchObject({ open: 1, unread: 1 });
    }
    expect(await rows()).toEqual([{ kind: 'disk_low', status: 'open', code: null }]);
    expect(lines).toContainEqual({
      group: 'disk',
      reason: 'Error',
      msg: 'system watch could not read',
    });

    diskFails = false;
    freePercent = 50;
    await w.run(minute(6));
    await w.run(minute(7));
    await w.run(minute(8));
    expect(await rows()).toEqual([{ kind: 'disk_low', status: 'resolved', code: null }]);
  });
});
