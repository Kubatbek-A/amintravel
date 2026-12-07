import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ChannelEventShapeError } from '../src/channels/channel-gateway.js';
import {
  WahaEventReader,
  WhatsAppNotConnectedYetError,
} from '../src/channels/whatsapp/waha-events.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { whatsappContacts, whatsappSession } from '../src/db/schema.js';
import {
  messageAck,
  messageAny,
  messageEdited,
  messageIdOf,
  messageReaction,
  messageRevoked,
  sessionStatus,
} from './support/waha-events.js';

/** Numbers of this file: tests of other files never list them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9968${tail()}`;
const lidOf = () => `55${tail()}${tail()}`.slice(0, 15);

/**
 * An event as the webhook stored it: the envelope without `me` and `environment`; `receivedAt` —
 * when it was stored (unset: now).
 */
function stored(envelope: Record<string, unknown> & { event: string }, receivedAt?: Date) {
  const kept: Record<string, unknown> = { ...envelope };
  delete kept['me'];
  delete kept['environment'];
  return {
    id: randomUUID(),
    event: envelope.event,
    payload: kept,
    ...(receivedAt === undefined ? {} : { receivedAt }),
  };
}

describe('the events of WAHA', () => {
  let pool: pg.Pool;
  let db: Db;
  let contacts: WhatsAppContacts;
  let reader: WahaEventReader;
  const numbers: string[] = [];

  /** A listed number WAHA resolved, with its LID. */
  const listed = async (options: { lid?: string | null; preexisting?: boolean | null } = {}) => {
    const number = numberOf();
    numbers.push(number);
    await contacts.save({
      number,
      lid: options.lid === undefined ? lidOf() : options.lid,
      preexisting: options.preexisting ?? false,
    });
    return { number, lid: (await contacts.contactOf(number))?.lid };
  };

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    contacts = new WhatsAppContacts(db);
    reader = new WahaEventReader(contacts);
  });

  afterEach(async () => {
    if (numbers.length > 0) {
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
      numbers.length = 0;
    }
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
  });

  afterAll(async () => {
    await pool.end();
  });

  describe('a message (message.any)', () => {
    // The account was connected long ago, unless a test says otherwise.
    beforeEach(async () => {
      await contacts.markConnected(new Date('2020-01-01T00:00:00Z'));
    });

    it("is the customer's message, named by number and LID, in the canonical id", async () => {
      const { number, lid } = await listed();
      const id = messageIdOf();
      const at = 1_791_619_200;

      const updates = await reader.read(
        stored(
          messageAny({ chat: `${number}@c.us`, id, body: 'Нужен тур в Анталью', timestamp: at }),
        ),
      );

      expect(updates).toEqual([
        {
          kind: 'inbound',
          message: {
            channel: 'whatsapp',
            account: 1,
            identities: [
              { kind: 'phone', externalId: number },
              { kind: 'lid', externalId: lid },
            ],
            externalId: id,
            type: 'text',
            text: 'Нужен тур в Анталью',
            occurredAt: new Date(at * 1000),
            attachments: [],
          },
        },
      ]);
    });

    it('finds the listed number of a chat by LID', async () => {
      const { number, lid } = await listed();

      const [update] = await reader.read(
        stored(messageAny({ chat: `${lid}@lid`, body: 'Привет' })),
      );

      expect(update).toMatchObject({
        kind: 'inbound',
        message: {
          identities: [
            { kind: 'phone', externalId: number },
            { kind: 'lid', externalId: lid },
          ],
        },
      });
    });

    it('drops, saying why, a message of a LID nobody resolved, a group, the statuses or a channel', async () => {
      for (const chat of [
        `${lidOf()}@lid`,
        '120363000000000000@g.us',
        'status@broadcast',
        '120363000000000001@newsletter',
      ]) {
        expect(await reader.read(stored(messageAny({ chat, body: 'текст' })))).toEqual([
          { kind: 'dropped', reason: 'unknown-chat' },
        ]);
      }
    });

    it("is a message from the phone when it is ours, the platform's echo included", async () => {
      const { number } = await listed();

      for (const source of ['app', 'api'] as const) {
        const [update] = await reader.read(
          stored(messageAny({ chat: `${number}@c.us`, fromMe: true, source, body: 'Ответ' })),
        );
        expect(update?.kind).toBe('from-phone');
      }
    });

    it('describes a file WAHA did not download by its type and name', async () => {
      const { number } = await listed();

      const [photo] = await reader.read(
        stored(
          messageAny({
            chat: `${number}@c.us`,
            body: 'Паспорт',
            media: { mimetype: 'image/jpeg', filename: 'passport.jpg' },
          }),
        ),
      );
      const [voice] = await reader.read(
        stored(
          messageAny({ chat: `${number}@c.us`, media: { mimetype: 'audio/ogg; codecs=opus' } }),
        ),
      );

      expect(photo).toMatchObject({
        message: {
          type: 'image',
          text: 'Паспорт',
          attachments: [{ mimeType: 'image/jpeg', fileName: 'passport.jpg' }],
        },
      });
      expect(voice).toMatchObject({
        message: {
          type: 'audio',
          text: null,
          attachments: [{ mimeType: 'audio/ogg; codecs=opus' }],
        },
      });
    });

    it('adds nothing older than the first connection of the number', async () => {
      const { number } = await listed();
      await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
      await contacts.markConnected(new Date('2026-10-10T08:00:00.700Z'));

      const before = await reader.read(
        stored(
          messageAny({
            chat: `${number}@c.us`,
            timestamp: Date.parse('2026-10-09T08:00:00Z') / 1000,
          }),
        ),
      );
      const after = await reader.read(
        stored(
          messageAny({
            chat: `${number}@c.us`,
            timestamp: Date.parse('2026-10-10T08:00:01Z') / 1000,
          }),
        ),
      );

      // WAHA dates a message in whole seconds: the very second of the connection is kept.
      const sameSecond = await reader.read(
        stored(
          messageAny({
            chat: `${number}@c.us`,
            timestamp: Date.parse('2026-10-10T08:00:00Z') / 1000,
          }),
        ),
      );

      expect(before).toEqual([{ kind: 'dropped', reason: 'before-connection' }]);
      expect(after).toHaveLength(1);
      expect(sameSecond).toHaveLength(1);
    });

    it('keeps no message while the moment of connection is unknown, and asks for a retry', async () => {
      const { number } = await listed();
      await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));

      await expect(
        reader.read(stored(messageAny({ chat: `${number}@c.us`, body: 'Здравствуйте' }))),
      ).rejects.toBeInstanceOf(WhatsAppNotConnectedYetError);
    });

    it('keeps a message the queue read only after the number was linked again, when it came while the earlier link worked', async () => {
      const { number } = await listed();
      await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
      // 2026-10-15: linked again at 19:40:31; written at 19:35:13, stored by the webhook a second later.
      await contacts.markConnected(new Date('2026-10-15T19:40:31.059Z'));
      const written = Date.parse('2026-10-15T19:35:13Z') / 1000;
      const message = (timestamp: number) =>
        messageAny({ chat: `${number}@c.us`, body: 'Да', timestamp });

      const live = await reader.read(
        stored(message(written), new Date('2026-10-15T19:35:14.022Z')),
      );
      // What WhatsApp brings to the new link: stored after the moment of the link.
      const brought = await reader.read(stored(message(written), new Date('2026-10-15T19:40:40Z')));
      // Stored before the moment was recorded, but written an hour before: history all the same.
      const old = await reader.read(
        stored(message(written - 3_600), new Date('2026-10-15T19:40:00Z')),
      );

      expect(live).toMatchObject([
        { kind: 'inbound', message: { text: 'Да', occurredAt: new Date(written * 1000) } },
      ]);
      expect(brought).toEqual([{ kind: 'dropped', reason: 'before-connection' }]);
      expect(old).toEqual([{ kind: 'dropped', reason: 'before-connection' }]);
    });

    it('marks the message of a contact the account talked to before as preexisting', async () => {
      const { number } = await listed({ preexisting: true });

      const [update] = await reader.read(stored(messageAny({ chat: `${number}@c.us` })));

      expect(update).toMatchObject({ kind: 'inbound', message: { preexisting: true } });
    });
  });

  it("reads the receipts of our own messages into statuses, not those of the customer's", async () => {
    const { number } = await listed();
    const id = messageIdOf();
    const chat = `${number}@c.us`;

    const statuses = [];
    for (const ack of [-1, 0, 1, 2, 3, 4] as const) {
      statuses.push(await reader.read(stored(messageAck(chat, id, ack))));
    }

    expect(statuses).toEqual([
      [
        {
          kind: 'status',
          ref: { channel: 'whatsapp', account: 1, externalId: id },
          status: 'failed',
          error: 'WhatsApp did not deliver the message',
        },
      ],
      [],
      [
        {
          kind: 'status',
          ref: { channel: 'whatsapp', account: 1, externalId: id },
          status: 'sent',
        },
      ],
      [
        {
          kind: 'status',
          ref: { channel: 'whatsapp', account: 1, externalId: id },
          status: 'delivered',
        },
      ],
      [
        {
          kind: 'status',
          ref: { channel: 'whatsapp', account: 1, externalId: id },
          status: 'read',
        },
      ],
      [
        {
          kind: 'status',
          ref: { channel: 'whatsapp', account: 1, externalId: id },
          status: 'read',
        },
      ],
    ]);
    expect(await reader.read(stored(messageAck(chat, id, 3, false)))).toEqual([]);
  });

  it('reads an edit as the new text of the message it names', async () => {
    const { number } = await listed();
    const editedId = messageIdOf();

    const updates = await reader.read(
      stored(
        messageEdited({
          chat: `${number}@c.us`,
          editedId,
          body: 'Нужен тур на двоих',
          timestamp: 1_791_619_260,
        }),
      ),
    );

    expect(updates).toEqual([
      {
        kind: 'edit',
        ref: { channel: 'whatsapp', account: 1, externalId: editedId },
        text: 'Нужен тур на двоих',
        editedAt: new Date(1_791_619_260_000),
      },
    ]);
  });

  it('reads a deletion as the message it names, at the time of the message that replaced it', async () => {
    const { lid } = await listed();
    const revokedId = messageIdOf();

    const updates = await reader.read(
      stored(messageRevoked({ chat: `${lid}@lid`, revokedId, timestamp: 1_791_619_300 })),
    );

    expect(updates).toEqual([
      {
        kind: 'revoke',
        ref: { channel: 'whatsapp', account: 1, externalId: revokedId },
        revokedAt: new Date(1_791_619_300_000),
      },
    ]);
  });

  it("reads the customer's reaction, its taking back, and leaves ours from the phone", async () => {
    const { number } = await listed();
    const chat = `${number}@c.us`;
    const reactedTo = `true_${chat}_${messageIdOf()}`;
    const timestamp = 1_791_619_400;

    const given = await reader.read(
      stored(messageReaction({ chat, emoji: '👍', reactedTo, timestamp })),
    );
    const takenBack = await reader.read(
      stored(messageReaction({ chat, emoji: '', reactedTo, timestamp })),
    );
    const ours = await reader.read(
      stored(messageReaction({ chat, fromMe: true, emoji: '❤️', reactedTo, timestamp })),
    );

    const ref = { channel: 'whatsapp', account: 1, externalId: reactedTo.split('_')[2] };
    expect(given).toEqual([
      { kind: 'reaction', ref, emoji: '👍', reactedAt: new Date(timestamp * 1000) },
    ]);
    expect(takenBack).toEqual([
      { kind: 'reaction', ref, emoji: null, reactedAt: new Date(timestamp * 1000) },
    ]);
    expect(ours).toEqual([]);
  });

  it('orders two reactions of one second by the milliseconds of their events', async () => {
    const { number } = await listed();
    const chat = `${number}@c.us`;
    const reactedTo = `true_${chat}_${messageIdOf()}`;
    const timestamp = 1_791_619_500;

    const [given] = await reader.read(
      stored({
        ...messageReaction({ chat, emoji: '👍', reactedTo, timestamp }),
        timestamp: timestamp * 1000 + 120,
      }),
    );
    const [takenBack] = await reader.read(
      stored({
        ...messageReaction({ chat, emoji: '', reactedTo, timestamp }),
        timestamp: timestamp * 1000 + 870,
      }),
    );

    expect(given).toMatchObject({ reactedAt: new Date(timestamp * 1000 + 120) });
    expect(takenBack).toMatchObject({ emoji: null, reactedAt: new Date(timestamp * 1000 + 870) });
  });

  it('reads a working session as connected, and one waiting for a QR code as unpaired, at the time of the event', async () => {
    const at = Date.parse('2026-10-10T08:00:00Z');

    expect(await reader.read(stored(sessionStatus('WORKING', at)))).toEqual([
      { kind: 'connected', at: new Date(at) },
    ]);
    expect(await reader.read(stored(sessionStatus('SCAN_QR_CODE', at)))).toEqual([
      { kind: 'unpaired', at: new Date(at) },
    ]);
    for (const status of ['STARTING', 'FAILED', 'STOPPED']) {
      expect(await reader.read(stored(sessionStatus(status, at)))).toEqual([]);
    }
  });

  it.each([
    ['a message without its sides', 'message.any', { id: 'false_x@c.us_3EB0AA', body: 'текст' }],
    [
      'a receipt WAHA does not document',
      'message.ack',
      { id: 'true_x@c.us_3EB0AA', from: 'a', to: 'b', fromMe: true, ack: 9 },
    ],
    ['a status WAHA does not document', 'session.status', { status: 'SLEEPING' }],
    ['an event it does not read', 'presence.update', {}],
  ])('refuses %s, naming only our id of the event', async (_name, event, payload) => {
    const id = randomUUID();

    const failure = await reader
      .read({ id, event, payload: { timestamp: Date.now(), payload } })
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ChannelEventShapeError);
    expect((failure as Error).message).toBe(
      `the channel event ${id} has a form its gateway does not read`,
    );
  });

  it('refuses a message whose id has a form WhatsApp does not give', async () => {
    const { number } = await listed();
    const event = stored(messageAny({ chat: `${number}@c.us` }));
    (event.payload['payload'] as { id: string }).id = `false_${number}@c.us_not an id`;

    await expect(reader.read(event)).rejects.toBeInstanceOf(ChannelEventShapeError);
  });
});
