import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { Reception } from '../channel-intake.js';
import { LidDirectory } from './lid-directory.js';
import { WahaIntake } from './waha-intake.js';
import { lidKey } from './whatsapp-contacts.js';

const KEY = 'test-webhook-key-0123456789abcdef0123';
const CUSTOMER = '996555000333';
const EXCLUDED = '996555000444';
/** The LID WAHA gave for EXCLUDED (whatsapp.contacts resolves the exceptions' LIDs). */
const EXCLUDED_LID = '323456789012345';
/** A LID nobody resolved yet. */
const NEW_LID = '423456789012345';
const OWNER = '996700000001';
const OWNER_LID = '100000000000009';
const NOW = Date.now();

/** An intake answering all but `excluded`; how many times it read the settings. */
function intakeAnsweringAll(excluded: string[], answerAll: unknown = true) {
  const source = {
    reads: 0,
    load() {
      source.reads += 1;
      return Promise.resolve([
        { key: 'whatsapp.answerAll', value: answerAll },
        { key: 'whatsapp.excludedNumbers', value: excluded },
        { key: 'whatsapp.allowedNumbers', value: [EXCLUDED] },
      ]);
    },
  };
  const config = loadConfig({
    DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin',
    WAHA_WEBHOOK_HMAC_KEY: KEY,
  });
  const lids = {
    lids: () =>
      Promise.resolve(
        new Map([
          [lidKey(1, EXCLUDED_LID), EXCLUDED],
          [lidKey(1, OWNER_LID), OWNER],
        ]),
      ),
  };
  const intake = new WahaIntake(
    config,
    new SettingsService(source, { warn: () => undefined }),
    new LidDirectory(lids),
  );
  return { intake, source };
}

function delivery(body: string) {
  const bytes = Buffer.from(body);
  const headers: Record<string, string> = {
    'x-webhook-hmac': createHmac('sha512', KEY).update(bytes).digest('hex'),
    'x-webhook-hmac-algorithm': 'sha512',
  };
  return { body: bytes, header: (name: string) => headers[name] };
}

function event(name: string, payload: Record<string, unknown>) {
  return JSON.stringify({
    id: 'evt_01K8TESTANSWERALL000000000',
    timestamp: NOW,
    session: 'default',
    metadata: {},
    engine: 'GOWS',
    event: name,
    payload,
    me: { id: `${OWNER}@c.us`, lid: `${OWNER_LID}@lid`, pushName: 'Owner' },
    environment: { version: '2026.9.2', engine: 'GOWS', tier: 'CORE' },
  });
}

const incoming = (from: string) => ({
  id: `false_${from}_3EB0C431C2E4D5F6A7B8`,
  timestamp: 1_760_000_000,
  from,
  to: `${OWNER}@c.us`,
  fromMe: false,
  body: 'Здравствуйте',
  hasMedia: false,
});
const outgoing = (to: string) => ({
  id: `true_${to}_3EB0AABBCCDDEEFF0011`,
  timestamp: 1_760_000_000,
  from: `${OWNER}@c.us`,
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

/** The webhook while «Отвечать всем» is on (stage 6, part 5). */
describe('the WAHA intake answering all', () => {
  it('admits a person of any number, either way, whatever the allow-list says', async () => {
    const { intake } = intakeAnsweringAll([EXCLUDED]);

    for (const name of ['message.any', 'message.ack', 'message.edited', 'message.reaction']) {
      for (const message of [incoming(`${CUSTOMER}@c.us`), outgoing(`${CUSTOMER}@c.us`)]) {
        expect((await intake.receive(delivery(event(name, message)))).outcome).toBe('admitted');
      }
    }
  });

  it.each(['message.any', 'message.ack', 'message.edited', 'message.reaction'])(
    'drops %s of an excluded number as `excluded`, by its number or its known LID',
    async (name) => {
      const { intake } = intakeAnsweringAll([EXCLUDED]);

      for (const chat of [
        `${EXCLUDED}@c.us`,
        `${EXCLUDED}@s.whatsapp.net`,
        `${EXCLUDED_LID}@lid`,
      ]) {
        expect(await intake.receive(delivery(event(name, incoming(chat))))).toEqual(
          droppedAs(name, 'excluded'),
        );
        expect(await intake.receive(delivery(event(name, outgoing(chat))))).toEqual(
          droppedAs(name, 'excluded'),
        );
      }
    },
  );

  it('admits a LID nobody resolved yet: the worker asks WAHA for its number', async () => {
    const { intake } = intakeAnsweringAll([EXCLUDED]);

    expect(
      (await intake.receive(delivery(event('message.any', incoming(`${NEW_LID}@lid`))))).outcome,
    ).toBe('admitted');
  });

  it.each([
    ['a group', '120363012345678901@g.us', 'group'],
    ['the statuses', 'status@broadcast', 'status'],
    ['a channel', '120363012345678901@newsletter', 'newsletter'],
    ['a broadcast list', '1600000000@broadcast', 'broadcast'],
    ['a chat id of an unknown form', `${CUSTOMER}@example`, 'unknown-chat'],
    ['the account itself', `${OWNER}@c.us`, 'own-chat'],
    ['the LID of the account itself', `${OWNER_LID}@lid`, 'own-chat'],
  ])('still drops a message of %s', async (_name, chat, reason) => {
    const { intake } = intakeAnsweringAll([]);

    expect(await intake.receive(delivery(event('message.any', incoming(chat))))).toEqual(
      droppedAs('message.any', reason),
    );
  });

  it('reads the rule from the cache of the settings, once for many events', async () => {
    const { intake, source } = intakeAnsweringAll([EXCLUDED]);

    for (const chat of [`${CUSTOMER}@c.us`, `${EXCLUDED}@c.us`, `${NEW_LID}@lid`]) {
      await intake.receive(delivery(event('message.any', incoming(chat))));
    }

    expect(source.reads).toBe(1);
  });

  it('keeps the allow-list while «Отвечать всем» is not stored as true', async () => {
    const { intake } = intakeAnsweringAll([EXCLUDED], 'yes');

    expect(
      await intake.receive(delivery(event('message.any', incoming(`${CUSTOMER}@c.us`)))),
    ).toEqual(droppedAs('message.any', 'not-listed'));
    expect(
      await intake.receive(delivery(event('message.any', incoming(`${NEW_LID}@lid`)))),
    ).toEqual(droppedAs('message.any', 'unknown-lid'));
    expect(
      (await intake.receive(delivery(event('message.any', incoming(`${EXCLUDED}@c.us`))))).outcome,
    ).toBe('admitted');
  });
});
