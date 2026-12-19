import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  aiRuns,
  attachments,
  channelWatch,
  conversations,
  customers,
  mediaRuns,
  messages,
  settingsHistory,
  supplierErrors,
  suppliers,
  whatsappSession,
} from '../src/db/schema.js';
import { ensureQueuesAt } from '../src/queue/pg-boss.js';
import { SystemAlertsStore } from '../src/system/system-alerts-store.js';
import { SystemReadings, TLS_FAILURE } from '../src/system/system-readings.js';
import type { SystemWatchOptions } from '../src/system/system-watch-options.js';
import { AiRunFixtures } from './support/ai-run-fixtures.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { settingsStub } from './support/worker-test-module.js';

const NOW = new Date();
const MINUTE = 60_000;
const ago = (ms: number) => new Date(NOW.getTime() - ms);

/**
 * What system.watch reads (stage 6, part 2), from a database of its own with rows of every group:
 * the channel, the calls of the model, the suppliers, the queue, the deliveries; the disk, the
 * status of the backups and the panel from outside as the options give them. And the table of the
 * alerts: one open of a kind.
 */
describe('what system.watch reads', () => {
  const created: string[] = [];
  const warnings: Record<string, unknown>[] = [];
  const logger = {
    warn: (fields: Record<string, unknown>, msg: string) => warnings.push({ ...fields, msg }),
  } as unknown as PinoLogger;
  let pool: pg.Pool;
  let db: Db;
  let dir: string;
  let server: Server;
  let answer = 200;
  let publicUrl: string;

  const readings = (options: Partial<SystemWatchOptions> = {}, lost?: number, nightly = true) =>
    new SystemReadings(
      db,
      // Stage 10, part 108: the catalogs are watched while the nightly syncs are on.
      settingsStub({ 'ai.dailyBudgetUsd': 5, 'suppliers.nightlySync': nightly }),
      {
        whatsapp: true,
        suppliers: [1, 2],
        mediaDir: undefined,
        backupStatusFile: undefined,
        publicUrl: undefined,
        pingKey: undefined,
        pingBaseUrl: 'http://127.0.0.1:9',
        ...options,
      },
      logger,
      lost === undefined ? undefined : { countListed: () => Promise.resolve(lost) },
    );

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    await ensureQueuesAt(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 4 });
    db = createDb(pool);
    // Migration 0134 (stage 10, part 110) switched the nightly syncs on just now: no catalog would
    // be stale for 48 hours. The tests switch them themselves.
    await db.delete(settingsHistory).where(eq(settingsHistory.key, 'suppliers.nightlySync'));
    dir = mkdtempSync(join(tmpdir(), 'amin-watch-'));
    server = createServer((_request, response) => {
      response.statusCode = answer;
      response.end('{}');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    publicUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/health/ready`;

    // The channel: the session stopped 7 minutes ago, a number was linked.
    await db.insert(channelWatch).values({
      channel: 'whatsapp',
      session: 'STOPPED',
      sessionSince: ago(7 * MINUTE),
      checkedAt: ago(20_000),
    });
    await db.insert(whatsappSession).values({ name: 'default', connectedAt: ago(60 * MINUTE) });
    // The model: a refusal for the money 3 minutes ago, a success an hour ago, a refused key of a
    // voice message, four failed passes within 15 minutes and one an hour ago.
    const [customer] = await db.insert(customers).values({ name: 'Айгуль' }).returning();
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    const fixtures = new AiRunFixtures(db);
    const turn = await fixtures.turn(conversation!.id);
    const run = (values: Partial<typeof aiRuns.$inferInsert>) =>
      fixtures.run(turn, conversation!.id, values);
    await run({ status: 'replied', costUsd: 0.0004, createdAt: ago(60 * MINUTE) });
    await run({ status: 'failed', error: 'model_quota_exceeded', createdAt: ago(3 * MINUTE) });
    // A pass whose first step was paid for and whose second step the model refused for the money:
    // one row, both a call that went through and a refusal, with the same moment.
    await run({
      status: 'failed',
      error: 'model_quota_exceeded',
      costUsd: 0.0002,
      createdAt: ago(2 * MINUTE),
    });
    for (const minutes of [2, 4, 6, 8]) {
      await run({ status: 'failed', error: 'model_timeout', createdAt: ago(minutes * MINUTE) });
    }
    await run({ status: 'failed', error: 'model_timeout', createdAt: ago(60 * MINUTE) });
    // The limit of the model (stage 9, part 3): two within 10 minutes, one at 30, one before the
    // last success.
    for (const minutes of [1, 5, 30, 61]) {
      await run({
        status: 'interrupted',
        error: 'model_rate_limited',
        createdAt: ago(minutes * MINUTE),
      });
    }
    const [voice] = await db
      .insert(messages)
      .values({
        conversationId: conversation!.id,
        channel: 'whatsapp',
        direction: 'in',
        author: 'customer',
        type: 'audio',
        status: 'received',
        occurredAt: ago(5 * MINUTE),
      })
      .returning();
    const [file] = await db
      .insert(attachments)
      .values({
        messageId: voice!.id,
        position: 0,
        status: 'stored',
        storageKey: `whatsapp/2026/10/${voice!.id}`,
      })
      .returning();
    await db.insert(mediaRuns).values({
      attachmentId: file!.id,
      conversationId: conversation!.id,
      kind: 'transcribe',
      model: 'gpt-4o-mini-transcribe',
      status: 'failed',
      error: 'stt_unauthorized',
      finishedAt: ago(4 * MINUTE),
      createdAt: ago(4 * MINUTE),
    });
    // The suppliers: two auth errors of kompas within the hour, one two hours ago; crystalbay
    // synced three days ago, kompas an hour ago.
    const [kompas] = await db
      .select()
      .from(suppliers)
      .where(sql`${suppliers.code} = 'kompas'`);
    await db
      .update(suppliers)
      .set({ lastSyncAt: ago(60 * MINUTE) })
      .where(sql`${suppliers.code} = 'kompas'`);
    await db
      .update(suppliers)
      .set({ lastSyncAt: ago(3 * 24 * 60 * MINUTE) })
      .where(sql`${suppliers.code} = 'crystalbay'`);
    for (const minutes of [10, 20, 120]) {
      await db.insert(supplierErrors).values({
        supplierId: kompas!.id,
        action: 'SearchTour_PRICES',
        code: 'auth',
        durationMs: 100,
        occurredAt: ago(minutes * MINUTE),
      });
    }
    // The queue: an ai.reply ready for 6 minutes, a message.send for 1 minute, one due later; two
    // dead letters within the hour, one two hours ago.
    const job = (name: string, startAfter: Date, createdOn = startAfter) =>
      pool.query(
        `INSERT INTO pgboss.job (name, data, state, start_after, created_on) VALUES ($1, '{}', 'created', $2, $3)`,
        [name, startAfter, createdOn],
      );
    await job('ai.reply', ago(6 * MINUTE));
    await job('message.send', ago(MINUTE));
    await job('ai.reply', new Date(NOW.getTime() + 10 * MINUTE), ago(20 * MINUTE));
    await job('dead-letter', ago(10 * MINUTE));
    await job('dead-letter', ago(30 * MINUTE));
    await job('dead-letter', ago(120 * MINUTE));
    // The deliveries: three failed within the hour, one two hours ago, one sent.
    for (const [minutes, status] of [
      [5, 'failed'],
      [15, 'failed'],
      [25, 'failed'],
      [120, 'failed'],
      [5, 'sent'],
    ] as const) {
      await db.insert(messages).values({
        conversationId: conversation!.id,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'Нашёл два тура',
        status,
        occurredAt: ago(minutes * MINUTE),
      });
    }
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(dir, { recursive: true, force: true });
    await pool.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('reads the channel, the calls of the model, the budget, the suppliers and the queue', async () => {
    const read = await readings().read(NOW);

    expect(read.channel).toMatchObject({ session: 'STOPPED', connected: true });
    expect(read.channel?.sessionSince.getTime()).toBe(ago(7 * MINUTE).getTime());
    expect(read.openai).toEqual({
      lastQuotaAt: ago(2 * MINUTE),
      lastKeyAt: ago(4 * MINUTE),
      lastOkAt: ago(60 * MINUTE),
      failedRuns: 4,
      // Stage 9, part 3: the limit of the model, since the last success (an hour ago).
      rateLimited: 3,
      rateLimitedRecent: 2,
    });
    // The spending of the day by Bishkek: the run of an hour ago may be of yesterday there.
    expect(read.budget?.budgetUsd).toBe(5);
    expect(read.budget?.spentUsd).toBeGreaterThanOrEqual(0);
    expect(read.suppliers).toEqual({
      authErrors: 2,
      authSupplier: 'kompas',
      staleCatalogs: 1,
      staleSupplier: 'crystalbay',
    });
    expect(read.queue).toEqual({
      stuckJobs: 1,
      stuckQueue: 'ai.reply',
      deadLetters: 2,
      failedDeliveries: 3,
    });
    expect(warnings).toEqual([]);
  });

  it('knows a number was linked here after the watchdog forgot its session: its messages stay', async () => {
    await db.delete(whatsappSession);
    try {
      expect((await readings().read(NOW)).channel).toMatchObject({ connected: true });
    } finally {
      await db.insert(whatsappSession).values({ name: 'default', connectedAt: ago(60 * MINUTE) });
    }
  });

  it('does not call a supplier that never synced stale until it is 48 hours old', async () => {
    const set = (createdAt: Date) =>
      db
        .update(suppliers)
        .set({ lastSyncAt: null, createdAt })
        .where(sql`${suppliers.code} = 'kompas'`);
    try {
      await set(NOW);
      expect((await readings().read(NOW)).suppliers).toMatchObject({ staleCatalogs: 1 });
      await set(ago(3 * 24 * 60 * MINUTE));
      expect((await readings().read(NOW)).suppliers).toMatchObject({ staleCatalogs: 2 });
    } finally {
      await db
        .update(suppliers)
        .set({ lastSyncAt: ago(60 * MINUTE) })
        .where(sql`${suppliers.code} = 'kompas'`);
    }
  });

  it('calls no catalog stale within 48 hours after the nightly syncs were switched on (stage 10, part 110)', async () => {
    const before = (await readings().read(NOW)).suppliers?.staleCatalogs;
    // The last change of the setting in its history is when it was switched (or reset).
    const switched = (at: Date) =>
      db.insert(settingsHistory).values({
        key: 'suppliers.nightlySync',
        oldValue: false,
        newValue: true,
        createdAt: at,
      });
    const unswitched = () =>
      db.delete(settingsHistory).where(eq(settingsHistory.key, 'suppliers.nightlySync'));
    try {
      expect(before).toBeGreaterThan(0);
      await switched(ago(60 * MINUTE));
      expect((await readings().read(NOW)).suppliers).toMatchObject({
        staleCatalogs: 0,
        staleSupplier: null,
      });
      await unswitched();
      await switched(ago(3 * 24 * 60 * MINUTE));
      expect((await readings().read(NOW)).suppliers?.staleCatalogs).toBe(before);
    } finally {
      await unswitched();
    }
  });

  it('calls no catalog stale while the nightly syncs at the suppliers are off (stage 10, part 108)', async () => {
    const read = await readings({}, undefined, false).read(NOW);

    expect(read.suppliers).toEqual({
      authErrors: 2,
      authSupplier: 'kompas',
      staleCatalogs: 0,
      staleSupplier: null,
    });
  });

  it('watches only what is configured here: no WAHA, no supplier, no disk, no status, no domain', async () => {
    const read = await readings({ whatsapp: false, suppliers: [] }).read(NOW);

    expect(read.channel).toBeNull();
    expect(read.lostMessages).toBeNull();
    expect(read.suppliers).toMatchObject({ staleCatalogs: 0, staleSupplier: null });
    expect(read.disk).toBeNull();
    expect(read.backup).toBeNull();
    expect(read.public).toBeNull();
  });

  it('counts the lost messages once in 10 minutes', async () => {
    let calls = 0;
    const counting = new SystemReadings(
      db,
      settingsStub({}),
      {
        whatsapp: true,
        suppliers: [],
        mediaDir: undefined,
        backupStatusFile: undefined,
        publicUrl: undefined,
        pingKey: undefined,
        pingBaseUrl: 'http://127.0.0.1:9',
      },
      logger,
      { countListed: () => Promise.resolve((calls += 1)) },
    );

    expect((await counting.read(NOW)).lostMessages).toBe(1);
    expect((await counting.read(new Date(NOW.getTime() + 9 * MINUTE))).lostMessages).toBe(1);
    expect((await counting.read(new Date(NOW.getTime() + 10 * MINUTE))).lostMessages).toBe(2);
    expect(calls).toBe(2);
  });

  it('reads the disk, the status of the backups and the panel from outside', async () => {
    const statusFile = join(dir, 'backups.json');
    const options = {
      mediaDir: dir,
      backupStatusFile: statusFile,
      publicUrl,
      statfs: () => Promise.resolve({ bavail: 30, bsize: 4096, blocks: 100 }),
    };

    let read = await readings(options).read(NOW);
    expect(read.disk).toEqual({ freeBytes: 30 * 4096, totalBytes: 100 * 4096 });
    expect(read.backup).toBe('missing');
    expect(read.public).toEqual({ ok: true, code: null });

    writeFileSync(statusFile, 'not json');
    answer = 503;
    read = await readings(options).read(NOW);
    expect(read.backup).toBe('unreadable');
    expect(read.public).toEqual({ ok: false, code: 'http_503' });

    writeFileSync(
      statusFile,
      '{"version":1,"backup":{"outcome":"ok","target":"local","lastOkAt":"2026-10-16T21:00:22Z","error":null},"check":null}',
    );
    read = await readings({ ...options, publicUrl: 'http://127.0.0.1:9/api/health/ready' }).read(
      NOW,
    );
    expect(read.backup).toMatchObject({ version: 1, backup: { outcome: 'ok' }, check: null });
    expect(read.public).toEqual({ ok: false, code: 'no_answer' });
    answer = 200;
  });

  it('names a failed handshake of TLS apart from silence', async () => {
    const secure = publicUrl.replace('http://', 'https://');
    expect((await readings({ publicUrl: secure }).read(NOW)).public).toEqual({
      ok: false,
      code: 'tls',
    });
    // The codes of node's TLS and of OpenSSL alone: not a socket's EPROTONOSUPPORT, nor a refusal.
    for (const code of [
      'CERT_HAS_EXPIRED',
      'ERR_TLS_CERT_ALTNAME_INVALID',
      'ERR_SSL_PACKET_LENGTH_TOO_LONG',
      'EPROTO',
      'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
      'DEPTH_ZERO_SELF_SIGNED_CERT',
      'SELF_SIGNED_CERT_IN_CHAIN',
    ]) {
      expect(TLS_FAILURE.test(code)).toBe(true);
    }
    for (const code of [
      'EPROTONOSUPPORT',
      'EPROTOTYPE',
      'ECONNREFUSED',
      'ECONNRESET',
      'ENOTFOUND',
      'UND_ERR_CONNECT_TIMEOUT',
    ]) {
      expect(TLS_FAILURE.test(code)).toBe(false);
    }
  });

  it('leaves out a group it cannot read, naming the group and the error alone', async () => {
    const read = await readings({
      mediaDir: dir,
      statfs: () => Promise.reject(new Error(`no disk at ${dir}`)),
    }).read(NOW);

    expect(read.disk).toBeUndefined();
    expect(read.queue).toBeDefined();
    expect(warnings).toEqual([
      { group: 'disk', reason: 'Error', msg: 'system watch could not read' },
    ]);
    warnings.length = 0;
  });

  it('keeps one open alert of a kind, sees it again, closes it', async () => {
    const store = new SystemAlertsStore(db);
    const finding = { code: 'ai.reply', value: 3 };

    expect(await store.open('queue_stuck', finding, ago(2 * MINUTE))).toBe(true);
    expect(await store.open('queue_stuck', finding, ago(MINUTE))).toBe(false);
    await store.seen('queue_stuck', { code: 'MESSAGE.SEND', value: 5 }, NOW);
    expect(await store.openAlerts()).toEqual([
      {
        kind: 'queue_stuck',
        code: 'message.send',
        value: 5,
        openedAt: ago(2 * MINUTE),
        lastSeenAt: NOW,
      },
    ]);
    expect(await store.list()).toEqual([
      {
        kind: 'queue_stuck',
        code: 'message.send',
        value: 5,
        since: ago(2 * MINUTE).toISOString(),
        lastSeen: NOW.toISOString(),
      },
    ]);

    expect(await store.resolve('queue_stuck', NOW)).toBe(true);
    expect(await store.resolve('queue_stuck', NOW)).toBe(false);
    expect(await store.openAlerts()).toEqual([]);
    expect(await store.open('queue_stuck', finding, NOW)).toBe(true);
  });

  it('reads the open alerts and the counts by their indexes', async () => {
    const plans: string[] = [];
    for (const statement of [
      `SELECT count(*) FROM ai_runs WHERE created_at > now() - interval '1 day' AND error = 'model_quota_exceeded'`,
      `SELECT count(*) FROM supplier_errors WHERE code = 'auth' AND occurred_at > now() - interval '1 hour'`,
      `SELECT count(*) FROM messages WHERE direction = 'out' AND status = 'failed' AND occurred_at > now() - interval '1 hour'`,
      `SELECT count(*) FROM pgboss.job WHERE name IN ('ai.reply', 'message.send') AND state < 'active' AND NOT blocked AND start_after < now() - interval '5 minutes'`,
      `SELECT kind FROM system_alerts WHERE status = 'open'`,
    ]) {
      const client = await pool.connect();
      try {
        await client.query('SET enable_seqscan = off');
        const { rows } = await client.query<{ 'QUERY PLAN': string }>(`EXPLAIN ${statement}`);
        plans.push(rows.map((row) => row['QUERY PLAN']).join('\n'));
      } finally {
        await client.query('RESET enable_seqscan');
        client.release();
      }
    }

    expect(plans[0]).toMatch(/ai_runs_created_at_idx/);
    expect(plans[1]).toMatch(/supplier_errors_(code_)?occurred_at_idx/);
    expect(plans[2]).toMatch(/messages_out_status_occurred_at_idx/);
    // pg-boss names the index of each table of jobs after it: job_common_i11.
    expect(plans[3]).toMatch(/_i11\b/);
    expect(plans[4]).toMatch(/system_alerts_kind_open_key/);
  });
});
