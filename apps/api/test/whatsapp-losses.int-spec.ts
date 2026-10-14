import { randomUUID } from 'node:crypto';
import { WhatsAppLossesSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { LostMessages } from '../src/channels/whatsapp/lost-messages.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { WhatsAppContactsSync } from '../src/channels/whatsapp/whatsapp-contacts-sync.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { channelEvents, settings, whatsappContacts, whatsappSession } from '../src/db/schema.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeWahaServer } from './support/fake-waha-server.js';
import { wamessage } from './support/waha-events.js';

const API_KEY = 'test-waha-api-key-0123456789abcdef01234';
/** Numbers of this file: tests of other files never list them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9963${tail()}`;
const lidOf = () => `22${tail()}${tail()}`.slice(0, 15);

/** The messages of the listed chats lost within the last day (stage 3, part 4c). */
describe('the lost messages of the listed chats', () => {
  const waha = new FakeWahaServer();
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;
  let manager: SignedInManager;
  let contacts: WhatsAppContacts;
  const events: string[] = [];
  const numbers: string[] = [];

  /** A listed number with one message from the phone, by its LID, that came to nothing. */
  const lostMessage = async () => {
    const number = numberOf();
    const lid = lidOf();
    numbers.push(number);
    await db
      .insert(settings)
      .values({ key: 'whatsapp.allowedNumbers', value: [number] })
      .onConflictDoUpdate({ target: settings.key, set: { value: [number] } });
    await contacts.save({ number, lid, preexisting: false });
    await contacts.markConnected(new Date(Date.now() - 60 * 60_000));
    const [row] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `evt_${randomUUID()}`,
        event: 'message.any',
        payload: {
          timestamp: Date.now(),
          payload: { ...wamessage({ chat: `${lid}@lid`, fromMe: true }), to: null },
        },
        processedAt: new Date(),
      })
      .returning({ id: channelEvents.id });
    events.push(row!.id);
    return { number, lid };
  };

  beforeAll(async () => {
    const base = await waha.start();
    app = await createTestApp({ env: { WAHA_URL: base, WAHA_API_KEY: API_KEY } });
    db = app.get<Db>(DATABASE);
    contacts = new WhatsAppContacts(db);
    admin = await signIn(app, { role: 'admin' });
    manager = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    if (events.length > 0) await db.delete(channelEvents).where(inArray(channelEvents.id, events));
    if (numbers.length > 0) {
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
    }
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
    events.length = 0;
    numbers.length = 0;
  });

  afterAll(async () => {
    await app.close();
    await waha.stop();
  });

  it('counts them for the «Каналы» section, to administrators only', async () => {
    const get = (as: SignedInManager) =>
      app.inject({
        method: 'GET',
        url: '/api/channels/whatsapp/losses',
        headers: { cookie: as.cookie },
      });
    expect(WhatsAppLossesSchema.parse((await get(admin)).json())).toEqual({ lostMessages: 0 });

    await lostMessage();

    expect((await get(admin)).json()).toEqual({ lostMessages: 1 });
    expect((await get(manager)).statusCode).toBe(403);
  });

  it('never counts the head of an album: it brings no message by design (stage 4, part 7)', async () => {
    const { lid } = await lostMessage();
    const head = {
      ...wamessage({ chat: `${lid}@lid` }),
      _data: { Info: { MediaType: 'collection' }, Message: { albumMessage: {} } },
    };
    const [row] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `evt_${randomUUID()}`,
        event: 'message.any',
        payload: { timestamp: Date.now(), payload: head },
        processedAt: new Date(),
      })
      .returning({ id: channelEvents.id });
    events.push(row!.id);

    const res = await app.inject({
      method: 'GET',
      url: '/api/channels/whatsapp/losses',
      headers: { cookie: admin.cookie },
    });

    expect(res.json()).toEqual({ lostMessages: 1 });
  });

  it('writes one line with their count when whatsapp.contacts runs, and nothing of the chat', async () => {
    const { number, lid } = await lostMessage();
    const lines: { fields: Record<string, unknown>; message: string }[] = [];
    const logger = {
      info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
      warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    } as unknown as PinoLogger;
    const current = new SettingsService(
      { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [number] }]) },
      { warn: () => undefined },
    );
    const sync = new WhatsAppContactsSync(
      null,
      contacts,
      current,
      logger,
      undefined,
      new LostMessages(db, current, contacts),
    );

    await sync.run();

    expect(lines.filter((line) => line.message === 'whatsapp messages not stored')).toEqual([
      { message: 'whatsapp messages not stored', fields: { lost: 1 } },
    ]);
    expect(JSON.stringify(lines)).not.toContain(number);
    expect(JSON.stringify(lines)).not.toContain(lid);
  });
});
