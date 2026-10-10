import type { INestApplicationContext } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { CHANNEL_GATEWAYS, type ChannelGateway } from '../src/channels/channel-gateway.js';
import type { WahaClient, WahaSessionStatus } from '../src/channels/whatsapp/waha-client.js';
import { WahaGateway } from '../src/channels/whatsapp/waha-gateway.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { WhatsAppContactsSync } from '../src/channels/whatsapp/whatsapp-contacts-sync.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { whatsappContacts, whatsappSession } from '../src/db/schema.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';

const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9968${tail()}`;
const lidOf = () => `44${tail()}${tail()}`.slice(0, 15);

/** WAHA as the sync sees it: a session in `status`, the LIDs it knows, the chats with history. */
function fakeWaha(options: {
  status?: WahaSessionStatus | null | 'down';
  lids?: Map<string, string>;
  history?: Set<string>;
  failing?: Set<string>;
}) {
  const asked: string[] = [];
  const client = {
    session: () => {
      asked.push('session');
      const status = options.status === undefined ? 'WORKING' : options.status;
      if (status === 'down') return Promise.reject(new Error('fetch failed http://waha:3000'));
      return Promise.resolve(status === null ? null : { status });
    },
    lidOf: (number: string) => {
      asked.push(`lid ${number}`);
      if (options.failing?.has(number)) return Promise.reject(new Error(`boom ${number}`));
      return Promise.resolve(options.lids?.get(number) ?? null);
    },
    hasMessageBefore: (chatId: string) => {
      const [name] = chatId.split('@');
      asked.push(`history ${chatId}`);
      return Promise.resolve(options.history?.has(name!) ?? false);
    },
  };
  return { client: client as unknown as WahaClient, asked };
}

describe('learning what the listed numbers need (whatsapp.contacts)', () => {
  let pool: pg.Pool;
  let db: Db;
  let contacts: WhatsAppContacts;
  const numbers: string[] = [];
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const listing = (listed: string[] | (() => string[])) =>
    new SettingsService(
      {
        load: () =>
          Promise.resolve([
            {
              key: 'whatsapp.allowedNumbers',
              value: typeof listed === 'function' ? listed() : listed,
            },
          ]),
      },
      { warn: () => undefined },
    );
  const number = () => {
    const created = numberOf();
    numbers.push(created);
    return created;
  };

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    contacts = new WhatsAppContacts(db);
  });

  afterEach(async () => {
    await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
    numbers.length = 0;
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    lines.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('stores the LID of every listed number, and whether its chat is older than the connection', async () => {
    const [old, fresh] = [number(), number()];
    const lid = lidOf();
    const waha = fakeWaha({ lids: new Map([[old, lid]]), history: new Set([old]) });
    await contacts.markConnected(new Date('2026-10-10T08:00:00Z'));

    await new WhatsAppContactsSync(waha.client, contacts, listing([old, fresh]), logger).run();

    expect(await contacts.contactOf(old)).toEqual({ lid, preexisting: true });
    expect(await contacts.contactOf(fresh)).toEqual({ lid: undefined, preexisting: false });
    expect(lines.at(-1)).toEqual({
      message: 'whatsapp contacts resolved',
      fields: { numbers: 2, lids: 1, removed: 0 },
    });
  });

  it('asks about the chat under the LID too, where GOWS keeps it', async () => {
    const listed = number();
    const lid = lidOf();
    const waha = fakeWaha({ lids: new Map([[listed, lid]]), history: new Set([lid]) });
    await contacts.markConnected(new Date('2026-10-10T08:00:00Z'));

    await new WhatsAppContactsSync(waha.client, contacts, listing([listed]), logger).run();

    expect(waha.asked).toEqual([
      'session',
      `lid ${listed}`,
      `history ${listed}@c.us`,
      `history ${lid}@lid`,
    ]);
    expect((await contacts.contactOf(listed))?.preexisting).toBe(true);
  });

  it('asks about the history of a number once', async () => {
    const listed = number();
    await contacts.markConnected(new Date('2026-10-10T08:00:00Z'));
    const first = fakeWaha({ history: new Set([listed]) });
    await new WhatsAppContactsSync(first.client, contacts, listing([listed]), logger).run();
    const second = fakeWaha({ history: new Set() });

    await new WhatsAppContactsSync(second.client, contacts, listing([listed]), logger).run();

    expect(second.asked).toEqual(['session', `lid ${listed}`]);
    expect((await contacts.contactOf(listed))?.preexisting).toBe(true);
  });

  it('records the moment of connection when the contacts job finds the session working', async () => {
    const listed = number();
    const waha = fakeWaha({ history: new Set([listed]) });
    const before = Date.now();

    await new WhatsAppContactsSync(waha.client, contacts, listing([listed]), logger).run();

    const at = await contacts.connectedAt();
    expect(at!.getTime()).toBeGreaterThanOrEqual(before);
    expect(at!.getTime()).toBeLessThanOrEqual(Date.now());
    expect((await contacts.contactOf(listed))?.preexisting).toBe(true);
    // The moment recorded first stays.
    await new WhatsAppContactsSync(waha.client, contacts, listing([listed]), logger).run();
    expect(await contacts.connectedAt()).toEqual(at);
  });

  it('forgets the numbers taken off the list and asks WAHA about the listed ones only', async () => {
    const [kept, dropped] = [number(), number()];
    await contacts.save({ number: dropped, lid: lidOf(), preexisting: true });
    const waha = fakeWaha({});

    await new WhatsAppContactsSync(waha.client, contacts, listing([kept]), logger).run();

    expect(await contacts.contactOf(dropped)).toBeUndefined();
    // The job records the moment of connection itself, so the kept number's history is asked at
    // once; the dropped number is never asked about.
    expect(waha.asked).toEqual(['session', `lid ${kept}`, `history ${kept}@c.us`]);
  });

  it.each([
    ['WAHA is not configured', null, 'whatsapp contacts not resolved: WAHA is not configured'],
    [
      'the session does not work',
      'SCAN_QR_CODE',
      'whatsapp contacts not resolved: the session does not work',
    ],
  ] as const)(
    'asks nothing while %s, but forgets the numbers taken off',
    async (_name, status, message) => {
      const dropped = number();
      await contacts.save({ number: dropped, lid: null, preexisting: null });
      const waha = fakeWaha({ status });

      await new WhatsAppContactsSync(
        status === null ? null : waha.client,
        contacts,
        listing([]),
        logger,
      ).run();

      expect(await contacts.contactOf(dropped)).toBeUndefined();
      expect(waha.asked.filter((call) => call !== 'session')).toEqual([]);
      expect(lines.at(-1)?.message).toBe(message);
    },
  );

  it('goes on to the next number when one fails, then fails the run so it is tried again', async () => {
    const [bad, good] = [number(), number()];
    const lid = lidOf();
    const waha = fakeWaha({ failing: new Set([bad]), lids: new Map([[good, lid]]) });
    await contacts.markConnected(new Date('2026-10-10T08:00:00Z'));

    await expect(
      new WhatsAppContactsSync(waha.client, contacts, listing([bad, good]), logger).run(),
    ).rejects.toThrow('1 of 2 numbers failed');

    expect(await contacts.contactOf(bad)).toBeUndefined();
    expect(await contacts.contactOf(good)).toEqual({ lid, preexisting: false });
    expect(lines.at(-1)).toEqual({
      message: 'whatsapp contacts partly resolved',
      fields: { numbers: 2, lids: 1, removed: 0, failed: 1 },
    });
    expect(JSON.stringify(lines)).not.toContain(bad);
  });

  it('takes WAHA that does not answer for a session that does not work, not for a failure', async () => {
    const listed = number();
    const waha = fakeWaha({ status: 'down' });

    await new WhatsAppContactsSync(waha.client, contacts, listing([listed]), logger).run();

    expect(waha.asked).toEqual(['session']);
    expect(lines.at(-1)).toEqual({
      message: 'whatsapp contacts not resolved: WAHA did not answer',
      fields: { removed: 0 },
    });
  });

  it('forgets a number taken off the list while the run asked WAHA', async () => {
    const [kept, dropped] = [number(), number()];
    let list = [kept, dropped];
    const waha = fakeWaha({});
    const asking = waha.client.lidOf.bind(waha.client);
    waha.client.lidOf = (phone: string, signal: AbortSignal) => {
      // An administrator takes the number off the list while WAHA is asked about it.
      if (phone === dropped) list = [kept];
      return asking(phone, signal);
    };

    await new WhatsAppContactsSync(
      waha.client,
      contacts,
      listing(() => list),
      logger,
    ).run();

    expect(await contacts.contactOf(dropped)).toBeUndefined();
    expect(await contacts.contactOf(kept)).toBeDefined();
    expect(lines.at(-1)!.fields).toMatchObject({ numbers: 2, removed: 1 });
  });

  it('writes counts only to the log', async () => {
    const listed = number();
    await new WhatsAppContactsSync(fakeWaha({}).client, contacts, listing([listed]), logger).run();

    expect(JSON.stringify(lines)).not.toContain(listed);
  });

  describe('in the worker', () => {
    let worker: INestApplicationContext | undefined;

    afterEach(async () => {
      await worker?.close();
      worker = undefined;
    });

    const gatewaysOf = async (env: Record<string, string>) => {
      worker = await createWorkerApp(
        loadConfig({
          DATABASE_URL: inject('databaseUrl'),
          LOG_LEVEL: 'silent',
          AMIN_RELEASE_CHECK: '1',
          ...env,
        }),
      );
      return worker.get<readonly ChannelGateway[]>(CHANNEL_GATEWAYS);
    };

    it('sends WhatsApp through WAHA once it is configured, and has no gateway before', async () => {
      expect(await gatewaysOf({})).toEqual([]);
      await worker!.close();

      const gateways = await gatewaysOf({
        WAHA_URL: 'http://waha:3000',
        WAHA_API_KEY: 'test-waha-api-key-0123456789abcdef01234',
      });

      expect(gateways).toHaveLength(1);
      expect(gateways[0]).toBeInstanceOf(WahaGateway);
      expect(gateways[0]!.channel).toBe('whatsapp');
    });
  });
});
