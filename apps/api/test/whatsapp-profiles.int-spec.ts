import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { WahaClient } from '../src/channels/whatsapp/waha-client.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { WhatsAppContactsSync } from '../src/channels/whatsapp/whatsapp-contacts-sync.js';
import {
  avatarKeyOf,
  PROFILE_REFRESH_MS,
  PROFILE_RETRY_MS,
  WhatsAppProfiles,
} from '../src/channels/whatsapp/whatsapp-profiles.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  customerIdentities,
  customers,
  whatsappContacts,
  whatsappSession,
} from '../src/db/schema.js';
import { LocalFileStorage } from '../src/files/local-file-storage.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9968${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const PICTURE = 'https://pps.whatsapp.net/v/t61/1_n.jpg';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const DAY = 24 * 60 * 60_000;

/** WAHA as the profiles see it: the names and picture of each number, and what was asked. */
function fakeWaha(
  profiles: Map<string, { name?: string; pushName?: string; picture?: Buffer }>,
  pictureFails: 'throw' | 'null' | null = null,
) {
  const asked: string[] = [];
  const of = (chatId: string) => profiles.get(chatId.split('@')[0]!);
  const client = {
    contact: (chatId: string) => {
      asked.push(`contact ${chatId}`);
      const profile = of(chatId);
      return Promise.resolve(
        profile === undefined
          ? null
          : { name: profile.name ?? null, pushName: profile.pushName ?? null },
      );
    },
    profilePictureUrl: (chatId: string) => {
      asked.push(`picture ${chatId}`);
      return Promise.resolve(of(chatId)?.picture === undefined ? null : `${PICTURE}?${chatId}`);
    },
    picture: (url: string) => {
      if (pictureFails === 'throw') return Promise.reject(new Error('cdn down'));
      if (pictureFails === 'null') return Promise.resolve(null);
      const bytes = of(url.split('?')[1]!)?.picture;
      return Promise.resolve(bytes === undefined ? null : { stream: Readable.from([bytes]) });
    },
  };
  return { client: client as unknown as WahaClient, asked };
}

/** The WhatsApp profiles of the listed customers (stage 3, live fixes). */
describe('the WhatsApp profiles of the customers', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;
  let mediaDir: string;
  let storage: LocalFileStorage;
  const created: string[] = [];
  const numbers: string[] = [];
  const logger = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;

  /** A customer who wrote from `number`. */
  const customerOf = async (
    number: string,
    values: Partial<typeof customers.$inferInsert> = {},
  ) => {
    const [customer] = await db
      .insert(customers)
      .values({ phone: number, ...values })
      .returning();
    created.push(customer!.id);
    await db.insert(customerIdentities).values({
      customerId: customer!.id,
      channel: 'whatsapp',
      kind: 'phone',
      externalId: number,
    });
    return customer!.id;
  };
  const stored = async (id: string) =>
    (await db.select().from(customers).where(eq(customers.id, id)))[0]!;
  const profilesOver = (client: WahaClient | null) =>
    new WhatsAppProfiles(db, client, storage, logger);

  beforeAll(async () => {
    mediaDir = await mkdtemp(join(tmpdir(), 'amin-profiles-'));
    storage = new LocalFileStorage(mediaDir);
    app = await createTestApp({ env: { MEDIA_DIR: mediaDir } });
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    if (created.length > 0) {
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
    if (numbers.length > 0) {
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
      numbers.length = 0;
      // whatsapp.contacts records the moment of connection when it finds none.
      await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    }
  });

  afterAll(async () => {
    await app.close();
    await rm(mediaDir, { recursive: true, force: true });
  });

  it('keeps the names and the picture of a listed customer, the picture in our storage', async () => {
    const number = numberOf();
    const id = await customerOf(number);
    const waha = fakeWaha(
      new Map([[number, { name: 'Айгуль (Анталья)', pushName: 'Aigul', picture: JPEG }]]),
    );
    const now = new Date();

    expect(await profilesOver(waha.client).refresh([number], now)).toEqual({
      checked: 1,
      failed: 0,
    });

    expect(await stored(id)).toMatchObject({
      contactName: 'Айгуль (Анталья)',
      whatsappName: 'Aigul',
      avatarKey: avatarKeyOf(id),
      profileCheckedAt: now,
    });
    expect(await readFile(join(mediaDir, avatarKeyOf(id)))).toEqual(JPEG);
  });

  it('asks about a profile once a day at most, and never about a number off the list or without a customer', async () => {
    const fresh = numberOf();
    const old = numberOf();
    const unlisted = numberOf();
    const silent = numberOf();
    await customerOf(fresh, { profileCheckedAt: new Date(Date.now() - DAY + 60_000) });
    const due = await customerOf(old, {
      profileCheckedAt: new Date(Date.now() - PROFILE_REFRESH_MS - 60_000),
    });
    await customerOf(unlisted);
    const waha = fakeWaha(new Map([[old, { pushName: 'Бакыт' }]]));

    await profilesOver(waha.client).refresh([fresh, old, silent]);

    expect(waha.asked).toEqual([`contact ${old}@c.us`, `picture ${old}@c.us`]);
    expect((await stored(due)).whatsappName).toBe('Бакыт');
  });

  it('keeps the last name known, and removes a picture WhatsApp no longer shows', async () => {
    const number = numberOf();
    const id = await customerOf(number, { contactName: 'Айгуль', whatsappName: 'Aigul' });
    await profilesOver(fakeWaha(new Map([[number, { picture: JPEG }]])).client).refresh([number]);
    await db.update(customers).set({ profileCheckedAt: null }).where(eq(customers.id, id));

    await profilesOver(fakeWaha(new Map([[number, {}]])).client).refresh([number]);

    expect(await stored(id)).toMatchObject({
      contactName: 'Айгуль',
      whatsappName: 'Aigul',
      avatarKey: null,
    });
    await expect(readFile(join(mediaDir, avatarKeyOf(id)))).rejects.toThrow();
  });

  it('keeps the names when the picture fails, keeps the picture kept, and asks again in an hour', async () => {
    const number = numberOf();
    const id = await customerOf(number);
    await profilesOver(fakeWaha(new Map([[number, { picture: JPEG }]])).client).refresh([number]);
    await db.update(customers).set({ profileCheckedAt: null }).where(eq(customers.id, id));
    const now = new Date();

    const profiles = new Map([[number, { name: 'Айгуль', pushName: 'Aigul', picture: JPEG }]]);
    expect(await profilesOver(fakeWaha(profiles, 'throw').client).refresh([number], now)).toEqual({
      checked: 1,
      failed: 0,
    });

    expect(await stored(id)).toMatchObject({
      contactName: 'Айгуль',
      whatsappName: 'Aigul',
      avatarKey: avatarKeyOf(id),
      profileCheckedAt: new Date(now.getTime() - PROFILE_REFRESH_MS + PROFILE_RETRY_MS),
    });
    expect(await readFile(join(mediaDir, avatarKeyOf(id)))).toEqual(JPEG);
  });

  it('keeps the picture kept when WAHA gives a stale address the CDN refuses', async () => {
    const number = numberOf();
    const id = await customerOf(number);
    await profilesOver(fakeWaha(new Map([[number, { picture: JPEG }]])).client).refresh([number]);
    await db.update(customers).set({ profileCheckedAt: null }).where(eq(customers.id, id));

    const profiles = new Map([[number, { picture: JPEG }]]);
    await profilesOver(fakeWaha(profiles, 'null').client).refresh([number]);

    expect((await stored(id)).avatarKey).toBe(avatarKeyOf(id));
    expect(await readFile(join(mediaDir, avatarKeyOf(id)))).toEqual(JPEG);
  });

  it('counts a failure without failing, and asks about it again in an hour, not on every run', async () => {
    const number = numberOf();
    const id = await customerOf(number);
    const failing = {
      contact: () => Promise.reject(new Error(`boom ${number}`)),
    } as unknown as WahaClient;
    const now = new Date();

    expect(await profilesOver(failing).refresh([number], now)).toEqual({ checked: 0, failed: 1 });
    expect((await stored(id)).profileCheckedAt).toEqual(
      new Date(now.getTime() - PROFILE_REFRESH_MS + PROFILE_RETRY_MS),
    );
    // The next run, ten minutes on, leaves it: a profile that keeps failing holds up no other.
    expect(
      await profilesOver(failing).refresh([number], new Date(now.getTime() + 10 * 60_000)),
    ).toEqual({ checked: 0, failed: 0 });
    expect(await profilesOver(null).refresh([number])).toEqual({ checked: 0, failed: 0 });
  });

  it("reads the name of the owner's address book by the LID of a listed number when the number gives none", async () => {
    const number = numberOf();
    const lid = `1${String(Math.floor(Math.random() * 1e13)).padStart(13, '0')}`;
    numbers.push(number);
    await db.insert(whatsappContacts).values({ number, lid, preexisting: false });
    const id = await customerOf(number);
    const waha = fakeWaha(
      new Map([
        [number, { pushName: 'Aigul' }],
        [lid, { name: 'Айгуль (Анталья)' }],
      ]),
    );

    await profilesOver(waha.client).refresh([number]);

    expect(waha.asked).toEqual([
      `contact ${number}@c.us`,
      `contact ${lid}@lid`,
      `picture ${number}@c.us`,
    ]);
    expect(await stored(id)).toMatchObject({
      contactName: 'Айгуль (Анталья)',
      whatsappName: 'Aigul',
    });
  });

  it('is refreshed by whatsapp.contacts while the session works', async () => {
    const number = numberOf();
    numbers.push(number);
    const id = await customerOf(number);
    const waha = fakeWaha(new Map([[number, { pushName: 'Aigul' }]]));
    const client = {
      ...(waha.client as unknown as Record<string, unknown>),
      session: () => Promise.resolve({ status: 'WORKING' }),
      lidOf: () => Promise.resolve(null),
      hasMessageBefore: () => Promise.resolve(false),
    } as unknown as WahaClient;
    const settings = new SettingsService(
      { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [number] }]) },
      { warn: () => undefined },
    );

    await new WhatsAppContactsSync(
      client,
      new WhatsAppContacts(db),
      settings,
      logger,
      profilesOver(client),
    ).run();

    expect((await stored(id)).whatsappName).toBe('Aigul');
  });

  it('serves the picture kept to a signed-in manager only, and nothing for a customer without one', async () => {
    const number = numberOf();
    const id = await customerOf(number);
    await profilesOver(fakeWaha(new Map([[number, { picture: JPEG }]])).client).refresh([number]);
    const bare = await customerOf(numberOf());
    const get = (customerId: string, cookie?: string) =>
      app.inject({
        method: 'GET',
        url: `/api/customers/${customerId}/avatar`,
        headers: cookie === undefined ? {} : { cookie },
      });

    const res = await get(id, manager.cookie);

    expect(res.statusCode).toBe(200);
    expect(res.rawPayload).toEqual(JPEG);
    expect(res.headers).toMatchObject({
      'content-type': 'image/jpeg',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
    });
    expect((await get(bare, manager.cookie)).statusCode).toBe(404);
    expect((await get('not-a-uuid', manager.cookie)).statusCode).toBe(400);
    expect((await get(id)).statusCode).toBe(401);
  });
});
