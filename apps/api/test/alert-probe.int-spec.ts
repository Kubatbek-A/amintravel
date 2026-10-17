import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { asc } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { systemAlerts } from '../src/db/schema.js';
import { runAlertProbe } from '../src/system/alert-probe.js';
import { MonitorPinger } from '../src/system/monitor-pinger.js';
import { SystemAlertsStore } from '../src/system/system-alerts-store.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

const KEY = 'pingkey_0123456789';

/**
 * The probe of the way of the alerts (stage 6, part 2): the alert `probe` opened and closed, and
 * the heartbeat of the fake monitor pinged failing, then well — or nothing without a key.
 */
describe('the alert probe', () => {
  const created: string[] = [];
  const pings: { path: string; body: string }[] = [];
  const logger = { warn: () => undefined } as unknown as PinoLogger;
  let pool: pg.Pool;
  let db: Db;
  let monitor: Server;
  let base: string;

  const pinger = (key: string | undefined) =>
    new MonitorPinger(
      { pingKey: key === undefined ? undefined : new Secret(key), pingBaseUrl: base },
      logger,
    );
  const rows = () =>
    db
      .select({ kind: systemAlerts.kind, status: systemAlerts.status, code: systemAlerts.code })
      .from(systemAlerts)
      .orderBy(asc(systemAlerts.openedAt));

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 2 });
    db = createDb(pool);
    monitor = createServer((request, response) => {
      let body = '';
      request.setEncoding('utf8');
      request.on('data', (chunk: string) => (body += chunk));
      request.on('end', () => {
        pings.push({ path: request.url ?? '', body });
        response.end('OK');
      });
    });
    await new Promise<void>((resolve) => monitor.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(monitor.address() as AddressInfo).port}`;
  });

  beforeEach(async () => {
    await db.delete(systemAlerts);
    pings.length = 0;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => monitor.close(() => resolve()));
    await pool.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('opens and closes the alert probe, and pings the heartbeat failing, then well', async () => {
    expect(await runAlertProbe(new SystemAlertsStore(db), pinger(KEY), 0)).toEqual({
      opened: true,
      resolved: true,
      pinged: 'yes',
    });

    expect(await rows()).toEqual([{ kind: 'probe', status: 'resolved', code: 'probe' }]);
    expect(pings).toEqual([
      { path: `/${KEY}/amin-heartbeat/fail`, body: 'probe' },
      { path: `/${KEY}/amin-heartbeat`, body: 'probe over' },
    ]);
  });

  it('without a key: the alert alone, nothing sent', async () => {
    expect(await runAlertProbe(new SystemAlertsStore(db), pinger(undefined), 0)).toEqual({
      opened: true,
      resolved: true,
      pinged: 'no_key',
    });
    expect(pings).toEqual([]);
  });

  it('closes a probe a killed run left open', async () => {
    await db.insert(systemAlerts).values({ kind: 'probe', code: 'probe' });

    expect(await runAlertProbe(new SystemAlertsStore(db), pinger(undefined), 0)).toEqual({
      opened: false,
      resolved: true,
      pinged: 'no_key',
    });
    expect(await rows()).toEqual([{ kind: 'probe', status: 'resolved', code: 'probe' }]);
  });

  it('says when the monitor did not take a ping', async () => {
    const outcome = await runAlertProbe(
      new SystemAlertsStore(db),
      new MonitorPinger({ pingKey: new Secret(KEY), pingBaseUrl: 'http://127.0.0.1:9' }, logger),
      0,
    );
    expect(outcome).toEqual({ opened: true, resolved: true, pinged: 'failed' });
  });
});
