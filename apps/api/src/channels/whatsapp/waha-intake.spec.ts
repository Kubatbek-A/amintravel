import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { Reception } from '../channel-intake.js';
import { LidDirectory } from './lid-directory.js';
import { STALE_EVENT_MS, WahaIntake } from './waha-intake.js';
import { secondNumber } from './waha-names.js';
import { lidKey } from './whatsapp-contacts.js';

const KEY = 'test-webhook-key-0123456789abcdef0123';
const LISTED = '996555000111';
const OTHER = '996555000222';
/** The LID WAHA gave for LISTED, and one for OTHER. */
const LISTED_LID = '123456789012345';
const OTHER_LID = '223456789012345';
/** The connected account: its number and its LID, as the envelope (`me`) names them. */
const OWNER = '996700000001';
const OWNER_LID = '100000000000009';
/** When the events of this file were made: now, so none of them is stale. */
const NOW = Date.now();

/**
 * An intake whose allow-list has `numbers`, and how many times it read the settings and the LIDs;
 * `key: null` — no webhook key is configured. The LIDs of LISTED, OTHER and the account itself
 * are resolved.
 */
function intakeListing(numbers: string[], key: string | null = KEY) {
  const lids = {
    reads: 0,
    lids() {
      lids.reads += 1;
      return Promise.resolve(
        new Map([
          [lidKey(1, LISTED_LID), LISTED],
          [lidKey(1, OTHER_LID), OTHER],
          [lidKey(1, OWNER_LID), OWNER],
        ]),
      );
    },
  };
  const source = {
    reads: 0,
    load() {
      source.reads += 1;
      return Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]);
    },
  };
  const config = loadConfig({
    DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin',
    ...(key === null ? {} : { WAHA_WEBHOOK_HMAC_KEY: key }),
  });
  const intake = new WahaIntake(
    config,
    new SettingsService(source, { warn: () => undefined }),
    new LidDirectory(lids),
  );
  return { intake, source, lids };
}

/** A delivery as WAHA makes it: the body and its signature with `key`. */
function delivery(body: string, headers: Record<string, string | undefined> = {}, key = KEY) {
  const bytes = Buffer.from(body);
  const all: Record<string, string | undefined> = {
    'x-webhook-hmac': createHmac('sha512', key).update(bytes).digest('hex'),
    'x-webhook-hmac-algorithm': 'sha512',
    ...headers,
  };
  return { body: bytes, header: (name: string) => all[name] };
}

/** A WAHA event: the envelope with `me` and `environment`, which are never kept. */
function event(name: string, payload: Record<string, unknown>, session = 'default', at = NOW) {
  return JSON.stringify({
    id: 'evt_01K8TESTINTAKE000000000000',
    timestamp: at,
    session,
    metadata: {},
    engine: 'GOWS',
    event: name,
    payload,
    me: { id: `${OWNER}@c.us`, lid: `${OWNER_LID}@lid`, pushName: 'Owner' },
    environment: { version: '2026.9.2', engine: 'GOWS', tier: 'CORE' },
  });
}

const incoming = (from: string, extra: Record<string, unknown> = {}) => ({
  id: `false_${from}_3EB0C431C2E4D5F6A7B8`,
  timestamp: 1_760_000_000,
  from,
  to: '996700000001@c.us',
  fromMe: false,
  body: 'Здравствуйте',
  hasMedia: false,
  ...extra,
});
const outgoing = (to: string) => ({
  id: `true_${to}_3EB0AABBCCDDEEFF0011`,
  timestamp: 1_760_000_000,
  from: '996700000001@c.us',
  to,
  fromMe: true,
  source: 'app',
  body: 'Добрый день',
});

const droppedAs = (event: string, reason: string): Reception => ({
  outcome: 'dropped',
  event,
  reason: reason as never,
});

describe('the WAHA intake', () => {
  afterEach(() => {
    secondNumber.open = false;
  });

  it('admits a message of a listed number, keeping the event without the account and the gateway', async () => {
    const { intake } = intakeListing([LISTED]);

    const reception = await intake.receive(
      delivery(event('message.any', incoming(`${LISTED}@c.us`))),
    );

    expect(reception).toEqual({
      outcome: 'admitted',
      account: 1,
      sourceId: 'evt_01K8TESTINTAKE000000000000',
      event: 'message.any',
      payload: {
        id: 'evt_01K8TESTINTAKE000000000000',
        timestamp: NOW,
        session: 'default',
        metadata: {},
        engine: 'GOWS',
        event: 'message.any',
        payload: incoming(`${LISTED}@c.us`),
      },
    });
  });

  it('admits what a manager wrote from the phone to a listed number, and the receipts of it', async () => {
    const { intake } = intakeListing([LISTED]);

    for (const name of ['message.any', 'message.ack', 'message.edited', 'message.reaction']) {
      const reception = await intake.receive(
        delivery(event(name, outgoing(`${LISTED}@s.whatsapp.net`))),
      );
      expect(reception.outcome).toBe('admitted');
    }
  });

  it('reads the chat of a deletion from the message that replaced the deleted one', async () => {
    const { intake } = intakeListing([LISTED]);
    const revoked = (after: unknown) =>
      intake.receive(
        delivery(event('message.revoked', { after, before: null, revokedMessageId: '3EB0' })),
      );

    expect((await revoked(incoming(`${LISTED}@c.us`))).outcome).toBe('admitted');
    expect(await revoked(incoming(`${OTHER}@c.us`))).toEqual(
      droppedAs('message.revoked', 'not-listed'),
    );
    expect(await revoked(null)).toEqual(droppedAs('message.revoked', 'no-chat'));
  });

  it.each(['message.any', 'message.ack', 'message.edited', 'message.reaction'])(
    'drops %s of a number the allow-list does not have, either way',
    async (name) => {
      const { intake } = intakeListing([LISTED]);

      expect(await intake.receive(delivery(event(name, incoming(`${OTHER}@c.us`))))).toEqual(
        droppedAs(name, 'not-listed'),
      );
      expect(await intake.receive(delivery(event(name, outgoing(`${OTHER}@c.us`))))).toEqual(
        droppedAs(name, 'not-listed'),
      );
    },
  );

  it('drops every chat while the allow-list is empty', async () => {
    const { intake } = intakeListing([]);

    expect(
      await intake.receive(delivery(event('message.any', incoming(`${LISTED}@c.us`)))),
    ).toEqual(droppedAs('message.any', 'not-listed'));
  });

  it.each([
    ['a group', '120363012345678901@g.us', 'group'],
    ['the statuses', 'status@broadcast', 'status'],
    ['a channel', '120363012345678901@newsletter', 'newsletter'],
    ['a broadcast list', '1600000000@broadcast', 'broadcast'],
    ['a LID nobody resolved', `${LISTED}@lid`, 'unknown-lid'],
    ['the LID of a number that is not listed', `${OTHER_LID}@lid`, 'not-listed'],
    ['a chat id of an unknown form', `${LISTED}@example`, 'unknown-chat'],
  ])('drops a message of %s, even with a listed number in it', async (_name, chat, reason) => {
    const { intake } = intakeListing([LISTED]);

    expect(
      await intake.receive(
        delivery(event('message.any', incoming(chat, { participant: `${LISTED}@c.us` }))),
      ),
    ).toEqual(droppedAs('message.any', reason));
  });

  it('admits a chat by the LID WAHA gave for a listed number, either way', async () => {
    const { intake } = intakeListing([LISTED]);

    for (const message of [incoming(`${LISTED_LID}@lid`), outgoing(`${LISTED_LID}@lid`)]) {
      expect((await intake.receive(delivery(event('message.any', message)))).outcome).toBe(
        'admitted',
      );
    }
  });

  it('drops the chat of a LID at once when its number leaves the list', async () => {
    let numbers = [LISTED];
    const config = loadConfig({
      DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin',
      WAHA_WEBHOOK_HMAC_KEY: KEY,
    });
    const settings = new SettingsService(
      { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
      { warn: () => undefined },
    );
    const lids = { lids: () => Promise.resolve(new Map([[lidKey(1, LISTED_LID), LISTED]])) };
    const intake = new WahaIntake(config, settings, new LidDirectory(lids));
    const body = event('message.any', incoming(`${LISTED_LID}@lid`));
    expect((await intake.receive(delivery(body))).outcome).toBe('admitted');

    numbers = [];
    settings.invalidate();

    expect(await intake.receive(delivery(body))).toEqual(droppedAs('message.any', 'not-listed'));
  });

  it('keeps the status of the session, which names no chat', async () => {
    const { intake } = intakeListing([]);

    const reception = await intake.receive(
      delivery(event('session.status', { name: 'default', status: 'WORKING', statuses: [] })),
    );

    expect(reception).toMatchObject({ outcome: 'admitted', event: 'session.status' });
    expect(JSON.stringify(reception)).not.toContain('996700000001');
  });

  it('drops the kinds of event it does not keep, naming only the known ones', async () => {
    const { intake } = intakeListing([LISTED]);
    const sides = incoming(`${LISTED}@c.us`);

    expect(await intake.receive(delivery(event('presence.update', sides)))).toEqual(
      droppedAs('other', 'unused-event'),
    );
    expect(await intake.receive(delivery(event(`${LISTED}.typed`, sides)))).toEqual(
      droppedAs('other', 'unused-event'),
    );
  });

  it('drops a signed delivery older than a week: one played back, not one WAHA makes', async () => {
    const { intake } = intakeListing([LISTED]);
    const old = Date.now() - STALE_EVENT_MS - 60_000;

    expect(
      await intake.receive(
        delivery(event('message.any', incoming(`${LISTED}@c.us`), 'default', old)),
      ),
    ).toEqual(droppedAs('message.any', 'stale'));
  });

  it('drops a signed delivery that has no timestamp as malformed', async () => {
    const { intake } = intakeListing([LISTED]);
    const body = JSON.parse(event('message.any', incoming(`${LISTED}@c.us`))) as Record<
      string,
      unknown
    >;
    delete body['timestamp'];

    expect(await intake.receive(delivery(JSON.stringify(body)))).toEqual(
      droppedAs('other', 'malformed'),
    );
  });

  it('drops an event of another session', async () => {
    const { intake } = intakeListing([LISTED]);

    expect(
      await intake.receive(delivery(event('message.any', incoming(`${LISTED}@c.us`), 'other'))),
    ).toEqual(droppedAs('message.any', 'other-session'));
  });

  it('drops an event of the second number’s session while the second number is closed (stage 10, part 54)', async () => {
    const { intake } = intakeListing([LISTED]);

    expect(
      await intake.receive(delivery(event('message.any', incoming(`${LISTED}@c.us`), 'second'))),
    ).toEqual(droppedAs('message.any', 'other-session'));
    expect(
      await intake.receive(delivery(event('message.any', incoming(`${LISTED}@c.us`)))),
    ).toMatchObject({ outcome: 'admitted', account: 1 });
  });

  it('admits an event of the session of the second number, naming that number (stage 10, part 54)', async () => {
    secondNumber.open = true;
    const { intake } = intakeListing([LISTED]);

    const reception = await intake.receive(
      delivery(event('message.any', incoming(`${LISTED}@c.us`), 'second')),
    );

    expect(reception).toMatchObject({ outcome: 'admitted', account: 2 });
    expect(
      await intake.receive(delivery(event('message.any', incoming(`${LISTED}@c.us`)))),
    ).toMatchObject({ outcome: 'admitted', account: 1 });
  });

  it('admits a LID by what the session of its own number resolved, not the other one (stage 10, part 54)', async () => {
    secondNumber.open = true;
    const { intake } = intakeListing([LISTED]);

    // LISTED_LID was resolved by the first number's session only.
    expect(
      await intake.receive(delivery(event('message.any', incoming(`${LISTED_LID}@lid`), 'second'))),
    ).toEqual(droppedAs('message.any', 'unknown-lid'));
  });

  it.each([
    ['not JSON', '{"id": '],
    ['JSON without an envelope', '[1, 2, 3]'],
    ['an envelope without a payload', '{"id":"evt_1","event":"message.any","session":"default"}'],
  ])('drops a signed body that is %s', async (_name, body) => {
    const { intake } = intakeListing([LISTED]);

    expect(await intake.receive(delivery(body))).toEqual(droppedAs('other', 'malformed'));
  });

  it('drops a message event that names no chat', async () => {
    const { intake } = intakeListing([LISTED]);

    expect(await intake.receive(delivery(event('message.ack', { id: '3EB0', ack: 3 })))).toEqual(
      droppedAs('message.ack', 'no-chat'),
    );
  });

  it('refuses a body without a valid signature before reading anything of it', async () => {
    const { intake, source } = intakeListing([LISTED]);
    const body = event('message.any', incoming(`${LISTED}@c.us`));

    for (const reception of [
      await intake.receive(delivery(body, { 'x-webhook-hmac': undefined })),
      await intake.receive(delivery(body, {}, 'another-key-0123456789abcdef0123')),
      await intake.receive(delivery(body, { 'x-webhook-hmac-algorithm': 'sha256' })),
      await intake.receive(delivery('not json at all', { 'x-webhook-hmac': 'ab'.repeat(64) })),
    ]) {
      expect(reception).toEqual({ outcome: 'unauthorized' });
    }
    expect(source.reads).toBe(0);
  });

  it('refuses every webhook while no key is configured', async () => {
    const { intake } = intakeListing([LISTED], null);

    expect(
      await intake.receive(delivery(event('message.any', incoming(`${LISTED}@c.us`)))),
    ).toEqual({ outcome: 'unauthorized' });
  });

  it('reads the allow-list and the LIDs once for many events', async () => {
    const { intake, source, lids } = intakeListing([LISTED]);

    for (let i = 0; i < 20; i += 1) {
      await intake.receive(delivery(event('message.any', incoming(`${OTHER}@c.us`))));
      await intake.receive(delivery(event('message.any', incoming(`${LISTED}@c.us`))));
      await intake.receive(delivery(event('message.any', incoming(`${LISTED_LID}@lid`))));
      await intake.receive(delivery(event('message.any', incoming(`${OTHER_LID}9@lid`))));
    }

    expect(source.reads).toBe(1);
    expect(lids.reads).toBe(1);
  });

  it('admits no LID while the LIDs cannot be read', async () => {
    const config = loadConfig({
      DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin',
      WAHA_WEBHOOK_HMAC_KEY: KEY,
    });
    const intake = new WahaIntake(
      config,
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [LISTED] }]) },
        { warn: () => undefined },
      ),
      new LidDirectory({
        lids: () => Promise.reject(new Error('database down')),
      }),
    );

    expect(
      await intake.receive(delivery(event('message.any', incoming(`${LISTED_LID}@lid`)))),
    ).toEqual(droppedAs('message.any', 'unknown-lid'));
  });
});

/** A message as GOWS gave it on the live number (2026-10-11): `to` is null either way. */
const gows = (message: Record<string, unknown>) => ({
  ...message,
  to: null,
  participant: null,
  source: 'app',
});

describe('the WAHA intake and the forms GOWS gives (seen on the live number, 2026-10-11)', () => {
  it("admits the customer's message by the LID of a listed number, with no `to`", async () => {
    const { intake } = intakeListing([LISTED]);

    const reception = await intake.receive(
      delivery(event('message.any', gows(incoming(`${LISTED_LID}@lid`)))),
    );

    expect(reception.outcome).toBe('admitted');
  });

  it('admits a message from the phone by the chat its id names, never the account it came from', async () => {
    const { intake } = intakeListing([LISTED]);
    const fromPhone = (chat: string) => gows({ ...outgoing(chat), from: `${OWNER}@c.us` });

    for (const chat of [`${LISTED}@c.us`, `${LISTED_LID}@lid`]) {
      expect((await intake.receive(delivery(event('message.any', fromPhone(chat))))).outcome).toBe(
        'admitted',
      );
    }
    expect(
      await intake.receive(delivery(event('message.any', fromPhone(`${OTHER}@c.us`)))),
    ).toEqual(droppedAs('message.any', 'not-listed'));
  });

  it.each(['message.ack', 'message.edited', 'message.reaction'])(
    'reads the chat of %s with no `to` the same way',
    async (name) => {
      const { intake } = intakeListing([LISTED]);

      for (const message of [outgoing(`${LISTED}@c.us`), incoming(`${LISTED_LID}@lid`)]) {
        expect((await intake.receive(delivery(event(name, gows(message))))).outcome).toBe(
          'admitted',
        );
      }
      expect(await intake.receive(delivery(event(name, gows(outgoing(`${OTHER}@c.us`)))))).toEqual(
        droppedAs(name, 'not-listed'),
      );
    },
  );

  it('reads the chat of a deletion with no `to` from the message that replaced the deleted one', async () => {
    const { intake } = intakeListing([LISTED]);
    const revoked = (after: unknown) =>
      intake.receive(
        delivery(event('message.revoked', { after, before: null, revokedMessageId: '3EB0' })),
      );

    expect((await revoked(gows(outgoing(`${LISTED_LID}@lid`)))).outcome).toBe('admitted');
    expect(await revoked(gows(outgoing(`${OTHER}@c.us`)))).toEqual(
      droppedAs('message.revoked', 'not-listed'),
    );
  });

  it('drops the chat with the account itself, by number or by LID, even when the list has it', async () => {
    const { intake } = intakeListing([LISTED, OWNER]);

    for (const message of [
      gows(outgoing(`${OWNER}@c.us`)),
      gows(incoming(`${OWNER}@c.us`)),
      gows(incoming(`${OWNER_LID}@lid`)),
    ]) {
      expect(await intake.receive(delivery(event('message.any', message)))).toEqual(
        droppedAs('message.any', 'own-chat'),
      );
    }
  });

  it('drops a message whose chat neither a side nor the id names', async () => {
    const { intake } = intakeListing([LISTED]);
    const bare = gows({ ...outgoing(`${LISTED}@c.us`), id: '3EB0AABBCCDDEEFF0011' });

    expect(await intake.receive(delivery(event('message.any', bare)))).toEqual(
      droppedAs('message.any', 'no-chat'),
    );
  });

  it.each([
    ['a group', '120363012345678901@g.us', 'group'],
    ['the statuses', 'status@broadcast', 'status'],
    ['a channel', '120363012345678901@newsletter', 'newsletter'],
    ['a broadcast list', '1600000000@broadcast', 'broadcast'],
  ])('still drops %s, either way', async (_name, chat, reason) => {
    const { intake } = intakeListing([LISTED]);

    for (const message of [incoming(chat), outgoing(chat)]) {
      expect(await intake.receive(delivery(event('message.any', gows(message))))).toEqual(
        droppedAs('message.any', reason),
      );
    }
  });
});
