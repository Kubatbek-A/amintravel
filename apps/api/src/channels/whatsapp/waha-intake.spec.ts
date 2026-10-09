import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { Reception } from '../channel-intake.js';
import { WahaIntake } from './waha-intake.js';

const KEY = 'test-webhook-key-0123456789abcdef0123';
const LISTED = '996555000111';
const OTHER = '996555000222';

/**
 * An intake whose allow-list has `numbers`, and how many times it read the settings; `key: null` —
 * no webhook key is configured.
 */
function intakeListing(numbers: string[], key: string | null = KEY) {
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
  const intake = new WahaIntake(config, new SettingsService(source, { warn: () => undefined }));
  return { intake, source };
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
function event(name: string, payload: Record<string, unknown>, session = 'default') {
  return JSON.stringify({
    id: 'evt_01K8TESTINTAKE000000000000',
    timestamp: 1_760_000_000_000,
    session,
    metadata: {},
    engine: 'GOWS',
    event: name,
    payload,
    me: { id: '996700000001@c.us', pushName: 'Owner' },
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
  it('admits a message of a listed number, keeping the event without the account and the gateway', async () => {
    const { intake } = intakeListing([LISTED]);

    const reception = await intake.receive(
      delivery(event('message.any', incoming(`${LISTED}@c.us`))),
    );

    expect(reception).toEqual({
      outcome: 'admitted',
      sourceId: 'evt_01K8TESTINTAKE000000000000',
      event: 'message.any',
      payload: {
        id: 'evt_01K8TESTINTAKE000000000000',
        timestamp: 1_760_000_000_000,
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

    for (const name of ['message.any', 'message.ack', 'message.edited']) {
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

  it.each(['message.any', 'message.ack', 'message.edited'])(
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
    ['a chat id of an unknown form', `${LISTED}@example`, 'unknown-chat'],
  ])('drops a message of %s, even with a listed number in it', async (_name, chat, reason) => {
    const { intake } = intakeListing([LISTED]);

    expect(
      await intake.receive(
        delivery(event('message.any', incoming(chat, { participant: `${LISTED}@c.us` }))),
      ),
    ).toEqual(droppedAs('message.any', reason));
  });

  it('drops the kinds of event it does not keep, naming only the known ones', async () => {
    const { intake } = intakeListing([LISTED]);
    const sides = incoming(`${LISTED}@c.us`);

    expect(await intake.receive(delivery(event('message.reaction', sides)))).toEqual(
      droppedAs('message.reaction', 'unused-event'),
    );
    expect(await intake.receive(delivery(event('session.status', { status: 'WORKING' })))).toEqual(
      droppedAs('session.status', 'unused-event'),
    );
    expect(await intake.receive(delivery(event(`${LISTED}.typed`, sides)))).toEqual(
      droppedAs('other', 'unused-event'),
    );
  });

  it('drops an event of another session', async () => {
    const { intake } = intakeListing([LISTED]);

    expect(
      await intake.receive(delivery(event('message.any', incoming(`${LISTED}@c.us`), 'other'))),
    ).toEqual(droppedAs('message.any', 'other-session'));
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

  it('reads the allow-list from the settings once for many events', async () => {
    const { intake, source } = intakeListing([LISTED]);

    for (let i = 0; i < 20; i += 1) {
      await intake.receive(delivery(event('message.any', incoming(`${OTHER}@c.us`))));
      await intake.receive(delivery(event('message.any', incoming(`${LISTED}@c.us`))));
    }

    expect(source.reads).toBe(1);
  });
});
