import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { Reception } from '../channel-intake.js';
import { InstagramCallError } from './instagram-client.js';
import { InstagramIntake, USERNAME_KEY } from './instagram-intake.js';

const APP_SECRET = '0123456789abcdef0123456789abcdef';
const VERIFY_TOKEN = 'verify-token-0123456789abcdef';
const ACCOUNT = '17841400000000000';
const LISTED = '1111111111';
const STRANGER = '2222222222';
const ENV = {
  DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin',
  INSTAGRAM_APP_SECRET: APP_SECRET,
  INSTAGRAM_VERIFY_TOKEN: VERIFY_TOKEN,
  INSTAGRAM_ACCESS_TOKEN: 'IGAAtest-access-token-0123456789abcdef',
  INSTAGRAM_ACCOUNT_ID: ACCOUNT,
  INSTAGRAM_ALLOWED_USERNAMES: 'second.account',
};
const USERNAMES: Record<string, string> = { [LISTED]: 'second.account', [STRANGER]: 'stranger' };

function intakeOf(
  options: {
    env?: Record<string, string>;
    usernameOf?: (igsid: string) => Promise<string | undefined>;
  } = {},
) {
  const asked: string[] = [];
  const warnings: Record<string, unknown>[] = [];
  const intake = new InstagramIntake(
    loadConfig(options.env ?? ENV),
    new SettingsService({ load: () => Promise.resolve([]) }, { warn: () => undefined }),
    {
      usernameOf: (igsid) => {
        asked.push(igsid);
        return options.usernameOf?.(igsid) ?? Promise.resolve(USERNAMES[igsid]);
      },
    },
    { warn: (fields) => warnings.push(fields) },
  );
  return { intake, asked, warnings };
}

const item = (sender: string, mid: string, message: Record<string, unknown> = {}) => ({
  sender: { id: sender },
  recipient: { id: ACCOUNT },
  timestamp: Date.now(),
  message: { mid, text: 'Здравствуйте', ...message },
});
const envelope = (...items: unknown[]) => ({
  object: 'instagram',
  entry: [{ id: ACCOUNT, time: Date.now(), messaging: items }],
});

function signed(body: unknown, secret = APP_SECRET) {
  const bytes = Buffer.from(JSON.stringify(body));
  const signature = `sha256=${createHmac('sha256', secret).update(bytes).digest('hex')}`;
  return {
    body: bytes,
    header: (name: string) => (name === 'x-hub-signature-256' ? signature : undefined),
  };
}

const kept = (reception: Reception) =>
  reception.outcome === 'admitted'
    ? ((reception.payload['entry'] as { messaging: Record<string, unknown>[] }[])[0]?.messaging ??
      [])
    : [];

describe('the Instagram intake', () => {
  it('keeps a listed person’s text, with the username, under its mid', async () => {
    const { intake } = intakeOf();

    const reception = await intake.receive(signed(envelope(item(LISTED, 'mid-1'))));

    expect(reception).toMatchObject({ outcome: 'admitted', sourceId: 'mid-1', event: 'messages' });
    const [entry] = kept(reception);
    expect(entry?.[USERNAME_KEY]).toBe('second.account');
    expect(entry?.['sender']).toEqual({ id: LISTED });
    expect(entry?.['message']).toEqual({ mid: 'mid-1', text: 'Здравствуйте' });
  });

  it('refuses a wrong, missing or malformed signature before reading anything', async () => {
    const { intake, asked } = intakeOf();
    const body = envelope(item(LISTED, 'mid-1'));

    for (const delivery of [
      signed(body, 'another-secret-0123456789abcdef'),
      { body: Buffer.from(JSON.stringify(body)), header: () => undefined },
      { body: Buffer.from(JSON.stringify(body)), header: () => 'sha256=xyz' },
    ]) {
      expect(await intake.receive(delivery)).toEqual({ outcome: 'unauthorized' });
    }
    expect(asked).toEqual([]);
  });

  it('drops a stranger without keeping anything of them', async () => {
    const { intake } = intakeOf();

    expect(await intake.receive(signed(envelope(item(STRANGER, 'mid-2'))))).toEqual({
      outcome: 'dropped',
      event: 'messages',
      reason: 'not-listed',
    });
  });

  it('keeps only the listed items of a delivery, under a hash of their mids', async () => {
    const { intake } = intakeOf();

    const reception = await intake.receive(
      signed(envelope(item(STRANGER, 'mid-3'), item(LISTED, 'mid-4'), item(LISTED, 'mid-5'))),
    );

    expect(kept(reception).map((entry) => (entry['message'] as { mid: string }).mid)).toEqual([
      'mid-4',
      'mid-5',
    ]);
    expect(reception).toMatchObject({
      sourceId: createHash('sha256').update('mid-4\nmid-5').digest('hex'),
    });
  });

  it.each([
    ['an echo', item(ACCOUNT, 'mid', { is_echo: true }), 'echo'],
    ['the account’s own message', { ...item(ACCOUNT, 'mid'), recipient: { id: LISTED } }, 'echo'],
    ['to another account', { ...item(LISTED, 'mid'), recipient: { id: '999' } }, 'other-session'],
    [
      'an attachment alone',
      item(LISTED, 'mid', { text: undefined, attachments: [] }),
      'unused-event',
    ],
    ['a deletion', item(LISTED, 'mid', { is_deleted: true }), 'unused-event'],
    ['an empty text', item(LISTED, 'mid', { text: '  ' }), 'unused-event'],
    [
      'a receipt',
      { ...item(LISTED, 'mid'), message: undefined, read: { mid: 'x' } },
      'unused-event',
    ],
    ['an item of another form', { sender: {} }, 'malformed'],
    ['an old one', { ...item(LISTED, 'mid'), timestamp: Date.now() - 8 * 86_400_000 }, 'stale'],
  ])('drops %s without asking for the sender', async (_name, entry, reason) => {
    const { intake, asked } = intakeOf();

    expect(await intake.receive(signed(envelope(entry)))).toEqual({
      outcome: 'dropped',
      event: 'messages',
      reason,
    });
    expect(asked).toEqual([]);
  });

  it('drops the entry of another account', async () => {
    const { intake } = intakeOf();
    const body = { object: 'instagram', entry: [{ id: '999', messaging: [item(LISTED, 'm')] }] };

    expect(await intake.receive(signed(body))).toMatchObject({ reason: 'other-session' });
  });

  it('reads the same item under `changes` with the field `messages`', async () => {
    const { intake } = intakeOf();
    const body = {
      object: 'instagram',
      entry: [
        {
          id: ACCOUNT,
          time: Date.now(),
          changes: [
            { field: 'comments', value: {} },
            { field: 'messages', value: item(LISTED, 'mid-6') },
          ],
        },
      ],
    };

    const reception = await intake.receive(signed(body));
    expect(reception).toMatchObject({ outcome: 'admitted', sourceId: 'mid-6' });
    expect(kept(reception)).toHaveLength(1);
  });

  it.each([
    ['not JSON', 'not json', 'other', 'malformed'],
    ['another object', { object: 'page', entry: [] }, 'other', 'unused-event'],
  ])('drops a delivery that is %s', async (_name, body, event, reason) => {
    const { intake } = intakeOf();
    const bytes = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const signature = `sha256=${createHmac('sha256', APP_SECRET).update(bytes).digest('hex')}`;

    expect(await intake.receive({ body: bytes, header: () => signature })).toEqual({
      outcome: 'dropped',
      event,
      reason,
    });
  });

  it('takes a failed lookup for not listed, logging no id', async () => {
    const { intake, warnings } = intakeOf({
      usernameOf: () => Promise.reject(new InstagramCallError('read a profile', 403, 200)),
    });

    expect(await intake.receive(signed(envelope(item(LISTED, 'mid-7'))))).toMatchObject({
      reason: 'not-listed',
    });
    expect(warnings).toEqual([{ status: 403, code: 200, failures: 1 }]);
  });

  it('keeps nobody while the list is empty', async () => {
    const { intake } = intakeOf({ env: { ...ENV, INSTAGRAM_ALLOWED_USERNAMES: '' } });

    expect(await intake.receive(signed(envelope(item(LISTED, 'mid-8'))))).toMatchObject({
      reason: 'not-listed',
    });
  });

  describe('the check of the address', () => {
    const query = (values: Record<string, string>) => (name: string) => values[name];

    it('answers the challenge when the word is ours', () => {
      const { intake } = intakeOf();

      expect(
        intake.handshake(
          query({
            'hub.mode': 'subscribe',
            'hub.verify_token': VERIFY_TOKEN,
            'hub.challenge': '1158201444',
          }),
        ),
      ).toBe('1158201444');
    });

    it.each([
      ['another word', { 'hub.verify_token': 'another-token-0123456789' }],
      ['no word', { 'hub.verify_token': undefined }],
      ['another mode', { 'hub.mode': 'unsubscribe' }],
      ['a challenge of another form', { 'hub.challenge': '<script>' }],
    ])('refuses %s', (_name, change) => {
      const { intake } = intakeOf();
      const values = {
        'hub.mode': 'subscribe',
        'hub.verify_token': VERIFY_TOKEN,
        'hub.challenge': '1158201444',
        ...change,
      } as Record<string, string>;

      expect(intake.handshake(query(values))).toBeNull();
    });
  });
});
