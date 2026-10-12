import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { ChannelWatch, RESTART_ROW_MS, restrictChannel } from '../src/channels/channel-watch.js';
import { NOT_LISTED } from '../src/channels/message-sender.js';
import type { WahaClient, WahaLimit } from '../src/channels/whatsapp/waha-client.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import {
  RESTART_INTERVAL_MS,
  RESTARTS_MAX,
  STARTING_TOO_LONG_MS,
  WhatsAppWatchdog,
} from '../src/channels/whatsapp/whatsapp-watchdog.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  type ChannelSessionState,
  channelWatch,
  conversations,
  customers,
  messages,
  whatsappContacts,
  whatsappSession,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';

const MINUTE = 60_000;
const NONE: WahaLimit = { active: false, until: null };

/** WAHA as the watchdog sees it: a session's state, its limits, what it was asked. */
function fakeWaha(options: {
  status?: ChannelSessionState | 'down';
  timelock?: WahaLimit | 'down';
  capping?: WahaLimit;
  restart?: 'refuse';
}) {
  const asked: string[] = [];
  const client = {
    session: () => {
      asked.push('session');
      const status = options.status ?? 'WORKING';
      if (status === 'down') return Promise.reject(new Error('fetch failed http://waha:3000'));
      return Promise.resolve(status === 'none' ? null : { status });
    },
    timelock: () => {
      asked.push('timelock');
      const limit = options.timelock ?? NONE;
      return limit === 'down' ? Promise.reject(new Error('boom')) : Promise.resolve(limit);
    },
    capping: () => {
      asked.push('capping');
      return Promise.resolve(options.capping ?? NONE);
    },
    sessionAction: (action: string) => {
      asked.push(action);
      return options.restart === 'refuse'
        ? Promise.reject(new Error('HTTP 422'))
        : Promise.resolve();
    },
  };
  return { client: client as unknown as WahaClient, asked };
}

describe('the watchdog of WhatsApp (channel.watchdog)', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let watch: ChannelWatch;
  let contacts: WhatsAppContacts;
  let stored: { key: string; value: unknown }[] = [];
  const created = new Set<string>();
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const watchdog = (client: WahaClient | null) =>
    new WhatsAppWatchdog(
      client,
      db,
      watch,
      contacts,
      new SettingsService({ load: () => Promise.resolve(stored) }, { warn: () => undefined }),
      queue,
      logger,
    );
  const watched = () => watch.read('whatsapp');
  const reconcileJobs = async () =>
    (
      await db.execute<{ id: string }>(
        sql`SELECT id FROM pgboss.job WHERE name = 'channel.reconcile' AND state = 'created'`,
      )
    ).rows.length;
  /** An outgoing message of a conversation of its own, in `status`, `at` minutes ago. */
  const outgoing = async (
    status: 'sent' | 'failed' | 'queued',
    minutesAgo: number,
    values: Partial<typeof messages.$inferInsert> = {},
  ) => {
    const [customer] = await db.insert(customers).values({}).returning({ id: customers.id });
    created.add(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning({ id: conversations.id });
    const [row] = await db
      .insert(messages)
      .values({
        conversationId: conversation!.id,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'Ответ',
        status,
        externalId: `3EB0${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`,
        occurredAt: new Date(Date.now() - minutesAgo * MINUTE),
        ...(status === 'failed' ? { error: 'WAHA did not answer' } : {}),
        ...values,
      })
      .returning({ id: messages.id });
    return row!.id;
  };

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    watch = new ChannelWatch(db, queue);
    contacts = new WhatsAppContacts(db);
    // What a worker of another file recorded (its watchdog runs every minute), and the jobs it
    // asked for, are not this file's.
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'channel.reconcile'`);
  });

  afterEach(async () => {
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name IN ('channel.reconcile', 'message.send')`,
    );
    if (created.size > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
      await db.delete(customers).where(inArray(customers.id, [...created]));
      created.clear();
    }
    stored = [];
    lines.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('watches nothing while WAHA is not configured', async () => {
    await watchdog(null).run();

    expect(await watched()).toBeUndefined();
  });

  it('records the state of the session, and keeps its time while it stays', async () => {
    const first = new Date(Date.now() - MINUTE);
    await watchdog(fakeWaha({ status: 'SCAN_QR_CODE' }).client).run(first);
    await watchdog(fakeWaha({ status: 'SCAN_QR_CODE' }).client).run();

    expect(await watched()).toMatchObject({
      session: 'SCAN_QR_CODE',
      sessionSince: first,
      restriction: null,
      restartedAt: null,
    });
    expect(lines.filter((line) => line.message === 'whatsapp session changed')).toEqual([
      { message: 'whatsapp session changed', fields: { from: null, to: 'SCAN_QR_CODE' } },
    ]);
  });

  it('takes WAHA that does not answer for a state, not a failure, and restarts nothing', async () => {
    await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
    const waha = fakeWaha({ status: 'down' });

    await watchdog(waha.client).run();

    expect(await watched()).toMatchObject({ session: 'unavailable' });
    expect(waha.asked).toEqual(['session']);
    expect(JSON.stringify(lines)).not.toContain('waha:3000');
  });

  describe("WhatsApp's limits on new contacts", () => {
    it('records a reachout timelock with its end, and the quota of new chats used up', async () => {
      const until = new Date(Date.now() + 60 * MINUTE);
      await watchdog(fakeWaha({ timelock: { active: true, until } }).client).run();
      expect(await watched()).toMatchObject({ restriction: 'timelock', restrictedUntil: until });

      await watchdog(fakeWaha({ capping: { active: true, until: null } }).client).run();
      expect(await watched()).toMatchObject({ restriction: 'capping', restrictedUntil: until });
      expect(lines.filter((line) => line.message === 'whatsapp restriction changed')).toHaveLength(
        2,
      );
    });

    it('lifts a restriction WhatsApp no longer has, or whose end passed', async () => {
      await watchdog(
        fakeWaha({ timelock: { active: true, until: new Date(Date.now() + MINUTE) } }).client,
      ).run();

      await watchdog(fakeWaha({ status: 'STARTING' }).client).run(
        new Date(Date.now() + 2 * MINUTE),
      );
      expect(await watched()).toMatchObject({ restriction: null, restrictedUntil: null });
    });

    it('keeps what it knew when WAHA cannot say', async () => {
      const until = new Date(Date.now() + 60 * MINUTE);
      await watchdog(fakeWaha({ timelock: { active: true, until } }).client).run();

      await watchdog(fakeWaha({ timelock: 'down' }).client).run();

      expect(await watched()).toMatchObject({ restriction: 'timelock', restrictedUntil: until });
    });
  });

  describe('restarts', () => {
    it.each(['FAILED', 'STOPPED'] as const)('a linked session %s', async (status) => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      const waha = fakeWaha({ status });

      await watchdog(waha.client).run();

      expect(waha.asked).toContain('restart');
      expect(await watched()).toMatchObject({ session: status, restartReason: 'session' });
      expect(lines).toContainEqual({
        message: 'whatsapp session restarted',
        fields: { session: status, reason: 'session' },
      });
    });

    it('a session starting too long, not one that has just begun', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      const start = new Date(Date.now() - STARTING_TOO_LONG_MS - MINUTE);
      const early = fakeWaha({ status: 'STARTING' });
      await watchdog(early.client).run(start);
      expect(early.asked).not.toContain('restart');

      const late = fakeWaha({ status: 'STARTING' });
      await watchdog(late.client).run();

      expect(late.asked).toContain('restart');
    });

    it('not a session that never worked with a number, nor one waiting for a QR code', async () => {
      const failed = fakeWaha({ status: 'FAILED' });
      await watchdog(failed.client).run();
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      const unpaired = fakeWaha({ status: 'SCAN_QR_CODE' });
      await watchdog(unpaired.client).run();

      expect([...failed.asked, ...unpaired.asked]).not.toContain('restart');
    });

    it('not twice within its interval', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      await watchdog(fakeWaha({ status: 'FAILED' }).client).run(
        new Date(Date.now() - RESTART_INTERVAL_MS + MINUTE),
      );
      const again = fakeWaha({ status: 'FAILED' });

      await watchdog(again.client).run();

      expect(again.asked).not.toContain('restart');
    });

    it('never while WhatsApp restricts the number', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      await watchdog(
        fakeWaha({ timelock: { active: true, until: new Date(Date.now() + 60 * MINUTE) } }).client,
      ).run();
      for (let i = 0; i < 3; i += 1) await outgoing('failed', 1);
      const waha = fakeWaha({ status: 'FAILED' });

      await watchdog(waha.client).run();

      expect(waha.asked).not.toContain('restart');
    });

    it('a session whose sends failed in a row since the last one taken, counting no refusal of the list', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      await outgoing('failed', 20);
      await outgoing('sent', 10);
      await outgoing('failed', 3);
      await outgoing('failed', 2, { error: NOT_LISTED });
      await outgoing('failed', 1);
      const two = fakeWaha({});
      await watchdog(two.client).run();
      expect(two.asked).not.toContain('restart');

      await outgoing('failed', 0);
      const three = fakeWaha({});
      await watchdog(three.client).run();

      expect(three.asked).toContain('restart');
      expect(await watched()).toMatchObject({ session: 'WORKING', restartReason: 'send_failures' });
    });

    it('counts no message WhatsApp did not deliver among the failures', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      for (let i = 0; i < 3; i += 1) {
        await outgoing('failed', 1, { error: 'WhatsApp did not deliver the message' });
      }
      const waha = fakeWaha({});

      await watchdog(waha.client).run();

      expect(waha.asked).not.toContain('restart');
    });

    it('counts no lasting refusal of one chat: three rejected replies restart nothing', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      for (let i = 0; i < 3; i += 1) {
        await outgoing('failed', 1, { error: 'WAHA refused the message: HTTP 400' });
      }
      const waha = fakeWaha({});

      await watchdog(waha.client).run();

      expect(waha.asked).not.toContain('restart');
    });

    it('stops restarting for send failures at the ceiling, though the session works', async () => {
      await contacts.markConnected(new Date(Date.now() - 600 * MINUTE));
      const base = Date.now();
      for (let n = 0; n < RESTARTS_MAX + 1; n += 1) {
        const at = new Date(base + (n + 1) * (RESTART_INTERVAL_MS + MINUTE));
        for (let i = 0; i < 3; i += 1) {
          await outgoing('failed', 0, { occurredAt: new Date(at.getTime() - 1_000) });
        }
        const waha = fakeWaha({});
        await watchdog(waha.client).run(at);
        expect(waha.asked.includes('restart')).toBe(n < RESTARTS_MAX);
      }
      expect(await watched()).toMatchObject({ session: 'WORKING', restartsInRow: RESTARTS_MAX });
    });

    it('clears the count of a send-failures restart once a message was taken after it', async () => {
      await contacts.markConnected(new Date(Date.now() - 600 * MINUTE));
      for (let i = 0; i < 3; i += 1) await outgoing('failed', 1);
      await watchdog(fakeWaha({}).client).run();
      expect(await watched()).toMatchObject({ restartsInRow: 1 });
      await outgoing('sent', 0);

      await watchdog(fakeWaha({}).client).run(new Date(Date.now() + MINUTE));

      expect(await watched()).toMatchObject({ restartsInRow: 0 });
    });

    it('keeps the count of a send-failures restart through a fall of the session after it', async () => {
      await contacts.markConnected(new Date(Date.now() - 600 * MINUTE));
      for (let i = 0; i < 3; i += 1) await outgoing('failed', 1);
      await watchdog(fakeWaha({}).client).run();
      const start = Date.now();
      const later = (n: number) => new Date(start + n * (RESTART_INTERVAL_MS + MINUTE));
      const fell = fakeWaha({ status: 'FAILED' });
      await watchdog(fell.client).run(later(1));
      expect(fell.asked).toContain('restart');

      await watchdog(fakeWaha({}).client).run(later(2));

      expect(await watched()).toMatchObject({
        session: 'WORKING',
        restartReason: 'send_failures',
        restartsInRow: 2,
      });
      await outgoing('sent', 0, { occurredAt: later(2) });
      await watchdog(fakeWaha({}).client).run(later(3));
      expect(await watched()).toMatchObject({ restartsInRow: 0 });
    });

    it('starts a row of its own when the session falls long after a send-failures restart', async () => {
      await contacts.markConnected(new Date(Date.now() - 600 * MINUTE));
      for (let i = 0; i < 3; i += 1) await outgoing('failed', 1);
      await watchdog(fakeWaha({}).client).run();
      const fell = fakeWaha({ status: 'FAILED' });

      await watchdog(fell.client).run(new Date(Date.now() + RESTART_ROW_MS + MINUTE));

      expect(fell.asked).toContain('restart');
      expect(await watched()).toMatchObject({ restartReason: 'session', restartsInRow: 1 });
    });

    it('restarts a fallen session long after a send-failures row reached the ceiling', async () => {
      await contacts.markConnected(new Date(Date.now() - 600 * MINUTE));
      for (let i = 0; i < 3; i += 1) await outgoing('failed', 1);
      await watchdog(fakeWaha({}).client).run();
      const start = Date.now();
      const soon = (n: number) => new Date(start + n * (RESTART_INTERVAL_MS + MINUTE));
      for (let n = 1; n < RESTARTS_MAX; n += 1) {
        await watchdog(fakeWaha({ status: 'FAILED' }).client).run(soon(n));
        await watchdog(fakeWaha({}).client).run(soon(n));
      }
      expect(await watched()).toMatchObject({
        restartReason: 'send_failures',
        restartsInRow: RESTARTS_MAX,
      });
      const fell = fakeWaha({ status: 'FAILED' });

      await watchdog(fell.client).run(new Date(soon(RESTARTS_MAX).getTime() + RESTART_ROW_MS));

      expect(fell.asked).toContain('restart');
      expect(await watched()).toMatchObject({ restartReason: 'session', restartsInRow: 1 });
    });

    it('stops restarting for silence at the ceiling, though the session works', async () => {
      await contacts.markConnected(new Date(Date.now() - 120 * MINUTE));
      stored = [
        { key: 'watchdog.silenceMinutes', value: 30 },
        { key: 'whatsapp.allowedNumbers', value: ['996700000001'] },
      ];
      const later = Date.now() + 100 * 24 * 60 * MINUTE;
      for (let n = 0; n < RESTARTS_MAX + 1; n += 1) {
        const waha = fakeWaha({});
        await watchdog(waha.client).run(new Date(later + n * 31 * MINUTE));
        expect(waha.asked.includes('restart')).toBe(n < RESTARTS_MAX);
      }
      expect(await watched()).toMatchObject({
        restartReason: 'silence',
        restartsInRow: RESTARTS_MAX,
      });
    });

    it('a session quiet longer than the setting allows, and never by default', async () => {
      await contacts.markConnected(new Date(Date.now() - 120 * MINUTE));
      // Events of other files may be stored: a run in the future is past all of them.
      const later = new Date(Date.now() + 100 * 24 * 60 * MINUTE);
      const byDefault = fakeWaha({});
      await watchdog(byDefault.client).run(later);
      expect(byDefault.asked).not.toContain('restart');

      stored = [
        { key: 'watchdog.silenceMinutes', value: 30 },
        { key: 'whatsapp.allowedNumbers', value: ['996700000001'] },
      ];
      const quiet = fakeWaha({});
      await watchdog(quiet.client).run(later);

      expect(quiet.asked).toContain('restart');
      expect(await watched()).toMatchObject({ restartReason: 'silence' });
    });

    it('stops restarting a session that three restarts did not bring back, until it works again', async () => {
      await contacts.markConnected(new Date(Date.now() - 600 * MINUTE));
      const at = (n: number) => new Date(Date.now() + n * (RESTART_INTERVAL_MS + MINUTE));
      for (let n = 0; n < RESTARTS_MAX; n += 1) {
        const waha = fakeWaha({ status: 'FAILED' });
        await watchdog(waha.client).run(at(n));
        expect(waha.asked).toContain('restart');
      }

      const refused = fakeWaha({ status: 'FAILED' });
      await watchdog(refused.client).run(at(RESTARTS_MAX));

      expect(refused.asked).not.toContain('restart');
      expect(await watched()).toMatchObject({ session: 'FAILED', restartsInRow: RESTARTS_MAX });
      await watchdog(fakeWaha({}).client).run(at(RESTARTS_MAX + 1));
      expect(await watched()).toMatchObject({ session: 'WORKING', restartsInRow: 0 });
      const again = fakeWaha({ status: 'FAILED' });
      await watchdog(again.client).run(at(RESTARTS_MAX + 2));
      expect(again.asked).toContain('restart');
    });

    it('records no restart WAHA refused', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));

      await watchdog(fakeWaha({ status: 'FAILED', restart: 'refuse' }).client).run();

      expect(await watched()).toMatchObject({ restartedAt: null, restartReason: null });
      expect(lines).toContainEqual({
        message: 'whatsapp session not restarted: WAHA refused',
        fields: { session: 'FAILED', reason: 'session' },
      });
    });
  });

  it('forgets what it knew of a number unlinked from the phone', async () => {
    await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
    await contacts.save({ number: '996800000001', lid: null, preexisting: true });

    // The row's time is the database's clock, the run's is Node's: a second ahead, so the row is
    // older than the run however close the two clocks are.
    await watchdog(fakeWaha({ status: 'SCAN_QR_CODE' }).client).run(new Date(Date.now() + 1_000));

    expect(await contacts.connectedAt()).toBeUndefined();
    expect(
      await db.select().from(whatsappContacts).where(eq(whatsappContacts.number, '996800000001')),
    ).toEqual([]);
  });

  describe('a session that works', () => {
    it('gives the held messages back, and asks for the reconcile once it came back', async () => {
      await watchdog(fakeWaha({ status: 'FAILED' }).client).run();
      const held = await outgoing('queued', 1, { heldAt: new Date() });

      await watchdog(fakeWaha({}).client).run();

      const [row] = await db.select().from(messages).where(eq(messages.id, held));
      expect(row!.heldAt).toBeNull();
      expect(await reconcileJobs()).toBe(1);
      expect(lines).toContainEqual({
        message: 'held messages given back',
        fields: { released: 1 },
      });
    });

    it('gives back no message held for a refused send within the hour, even when WAHA reports no restriction', async () => {
      await restrictChannel(db, 'whatsapp', 'timelock');
      const held = await outgoing('queued', 1, { heldAt: new Date() });

      await watchdog(fakeWaha({ timelock: NONE, capping: NONE }).client).run();

      const [row] = await db.select().from(messages).where(eq(messages.id, held));
      expect(row!.heldAt).toBeInstanceOf(Date);
      expect(await watched()).toMatchObject({ restriction: 'timelock' });
      const jobs = await db.execute<{ id: string }>(
        sql`SELECT id FROM pgboss.job WHERE name = 'message.send' AND data->>'messageId' = ${held}`,
      );
      expect(jobs.rows).toHaveLength(0);
    });

    it('does not shorten a restriction a send recorded: an earlier end, or none, from WAHA', async () => {
      await restrictChannel(db, 'whatsapp', 'timelock');
      const held = await outgoing('queued', 1, { heldAt: new Date() });
      const sixMinutes = new Date(Date.now() + 6 * MINUTE);

      await watchdog(
        fakeWaha({ timelock: { active: true, until: new Date(Date.now() + 5 * MINUTE) } }).client,
      ).run();
      await watchdog(fakeWaha({ timelock: NONE }).client).run(sixMinutes);
      let [row] = await db.select().from(messages).where(eq(messages.id, held));
      expect(row!.heldAt).toBeInstanceOf(Date);

      await watchdog(fakeWaha({ capping: { active: true, until: null } }).client).run(sixMinutes);
      await watchdog(fakeWaha({}).client).run(new Date(Date.now() + 10 * MINUTE));
      [row] = await db.select().from(messages).where(eq(messages.id, held));
      expect(row!.heldAt).toBeInstanceOf(Date);
      expect((await watched())!.restrictedUntil!.getTime()).toBeGreaterThan(
        Date.now() + 50 * MINUTE,
      );
    });

    it('keeps holding the messages to new contacts while WhatsApp restricts the number', async () => {
      const until = new Date(Date.now() + 60 * MINUTE);
      const held = await outgoing('queued', 1, { heldAt: new Date() });

      await watchdog(fakeWaha({ timelock: { active: true, until } }).client).run();

      const [row] = await db.select().from(messages).where(eq(messages.id, held));
      expect(row!.heldAt).toBeInstanceOf(Date);
    });

    it('asks for the reconcile every period, not more often', async () => {
      await watchdog(fakeWaha({}).client).run();
      expect(await reconcileJobs()).toBe(1);
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'channel.reconcile'`);
      await watch.markReconciled('whatsapp', new Date());

      await watchdog(fakeWaha({}).client).run();
      expect(await reconcileJobs()).toBe(0);

      await watchdog(fakeWaha({}).client).run(new Date(Date.now() + 5 * MINUTE));
      expect(await reconcileJobs()).toBe(1);
    });
  });
});
