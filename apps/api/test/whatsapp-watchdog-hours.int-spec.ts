import { eq, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { ChannelWatch } from '../src/channels/channel-watch.js';
import type { WahaClient, WahaLimit } from '../src/channels/whatsapp/waha-client.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { WhatsAppWatchdog } from '../src/channels/whatsapp/whatsapp-watchdog.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { type ChannelWatchRow, channelWatch, whatsappSession } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';

const NONE: WahaLimit = { active: false, until: null };
/** Moments in Bishkek (UTC+6), in a week no event of any test reaches. */
const bishkek = (local: string) => new Date(`${local}:00+06:00`);
/** Saturday 18:00: the hours of work of the week end; the number was linked then. */
const LINKED = bishkek('2027-01-02T18:00');

/** WAHA whose session works, without limits: what the watchdog asked of it. */
function fakeWaha() {
  const asked: string[] = [];
  const client = {
    session: () => Promise.resolve({ status: 'WORKING' }),
    timelock: () => Promise.resolve(NONE),
    capping: () => Promise.resolve(NONE),
    sessionAction: (action: string) => {
      asked.push(action);
      return Promise.resolve();
    },
  };
  return { client: client as unknown as WahaClient, asked };
}

/**
 * The silence of the channel while «Отвечать всем» is on (stage 6, part 5; spec, section 8
 * «Сторож канала»): only the hours of work count — Monday to Saturday 09:00–18:00 in Bishkek.
 */
describe('the silence of WhatsApp within the hours of work', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let watch: ChannelWatch;
  let contacts: WhatsAppContacts;
  let before: ChannelWatchRow | undefined;
  const logger = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;

  /** A watchdog over these stored settings: a silence of 120 minutes. */
  const watchdog = (client: WahaClient, answerAll: boolean) =>
    new WhatsAppWatchdog(
      client,
      db,
      watch,
      contacts,
      new SettingsService(
        {
          load: () =>
            Promise.resolve([
              { key: 'watchdog.silenceMinutes', value: 120 },
              // The hours of this test (the default is 10:00 since stage 9, part 3).
              {
                key: 'business.workHours',
                value: { days: [1, 2, 3, 4, 5, 6], from: '09:00', to: '18:00' },
              },
              { key: 'whatsapp.answerAll', value: answerAll },
              { key: 'whatsapp.allowedNumbers', value: ['996700000001'] },
            ]),
        },
        { warn: () => undefined },
      ),
      queue,
      logger,
    );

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
    [before] = await db.select().from(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterEach(async () => {
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'channel.reconcile'`);
  });

  afterAll(async () => {
    if (before !== undefined) await db.insert(channelWatch).values(before);
    await pool.end();
  });

  it('keeps a session quiet through the night and the day off, and restarts it two hours into Monday', async () => {
    await contacts.markConnected(LINKED);

    for (const at of ['2027-01-03T23:00', '2027-01-04T10:00', '2027-01-04T10:59']) {
      const waha = fakeWaha();
      await watchdog(waha.client, true).run(bishkek(at));
      expect(waha.asked).toEqual([]);
    }
    const waha = fakeWaha();
    await watchdog(waha.client, true).run(bishkek('2027-01-04T11:01'));

    expect(waha.asked).toEqual(['restart']);
    expect(await watch.read('whatsapp')).toMatchObject({ restartReason: 'silence' });
  });

  it('counts every minute while «Отвечать всем» is off, as before', async () => {
    await contacts.markConnected(LINKED);
    const waha = fakeWaha();

    await watchdog(waha.client, false).run(bishkek('2027-01-03T23:00'));

    expect(waha.asked).toEqual(['restart']);
    expect(await watch.read('whatsapp')).toMatchObject({ restartReason: 'silence' });
  });
});
