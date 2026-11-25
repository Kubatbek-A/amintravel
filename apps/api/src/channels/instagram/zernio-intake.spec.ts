import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.js';
import { SettingsService } from '../../settings/settings.service.js';
import { ZernioIntake } from './zernio-intake.js';

const SECRET = 'whsec-0123456789abcdef';
const ACCOUNT = '66b2e19d8c3f5a7e9d0b1c2d';
const ENV = {
  DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin',
  ZERNIO_API_KEY: 'sk-test-0123456789abcdef',
  ZERNIO_WEBHOOK_SECRET: SECRET,
  ZERNIO_ACCOUNT_ID: ACCOUNT,
  INSTAGRAM_ALLOWED_USERNAMES: 'listed.user',
};

function intakeOf(env: Record<string, string> = ENV) {
  const warnings: Record<string, unknown>[] = [];
  const intake = new ZernioIntake(
    loadConfig(env),
    new SettingsService({ load: () => Promise.resolve([]) }, { warn: () => undefined }),
    { warn: (fields) => warnings.push(fields) },
    {
      cachedAccountId: () => Promise.resolve(ACCOUNT),
      current: () => Promise.resolve(null),
      markNeedsReconnect: () => Promise.resolve(),
      markWorking: () => Promise.resolve(),
    },
  );
  return { intake, warnings };
}

const received = (
  overrides: Record<string, unknown> = {},
  message: Record<string, unknown> = {},
) => ({
  id: 'evt-1',
  event: 'message.received',
  timestamp: new Date().toISOString(),
  account: { accountId: ACCOUNT },
  conversation: { participantUsername: 'listed.user', participantName: 'Listed' },
  message: {
    id: 'm-1',
    conversationId: 'conv-1',
    platform: 'instagram',
    platformMessageId: 'mid-1',
    direction: 'incoming',
    text: 'Здравствуйте',
    sender: { id: '111', username: 'Listed.User', name: 'Listed' },
    sentAt: new Date().toISOString(),
    sentVia: null,
    ...message,
  },
  ...overrides,
});

const sent = (message: Record<string, unknown> = {}) =>
  received(
    { id: 'evt-2', event: 'message.sent' },
    {
      direction: 'outgoing',
      sender: { id: ACCOUNT, username: 'agency', name: 'Agency' },
      sentVia: null,
      ...message,
    },
  );

function delivery(body: unknown, secret = SECRET) {
  const bytes = Buffer.from(JSON.stringify(body));
  const signature = createHmac('sha256', secret).update(bytes).digest('hex');
  return {
    body: bytes,
    header: (name: string) => (name === 'x-zernio-signature' ? signature : undefined),
  };
}

describe('the Zernio intake', () => {
  it('refuses a missing or a wrong signature', async () => {
    const { intake } = intakeOf();
    await expect(
      intake.receive({ body: Buffer.from('{}'), header: () => undefined }),
    ).resolves.toEqual({ outcome: 'unauthorized' });
    await expect(intake.receive(delivery(received(), 'wrong-secret'))).resolves.toEqual({
      outcome: 'unauthorized',
    });
  });

  it('keeps a listed sender’s text under the id of the event, with the conversation as the address', async () => {
    const { intake } = intakeOf();
    const reception = await intake.receive(delivery(received()));
    expect(reception).toMatchObject({
      outcome: 'admitted',
      sourceId: 'evt-1',
      event: 'message.received',
      payload: {
        address: 'zernio:conv-1',
        platformMessageId: 'mid-1',
        text: 'Здравствуйте',
        username: 'listed.user',
        name: 'Listed',
      },
    });
  });

  it('never keeps a sender outside the list, and keeps everyone with *', async () => {
    const stranger = received({}, { sender: { id: '222', username: 'stranger' } });
    const delivered = delivery({
      ...stranger,
      conversation: { participantUsername: 'stranger' },
    });
    await expect(intakeOf().intake.receive(delivered)).resolves.toEqual({
      outcome: 'dropped',
      event: 'message.received',
      reason: 'not-listed',
    });
    const all = intakeOf({ ...ENV, INSTAGRAM_ALLOWED_USERNAMES: '*' });
    await expect(all.intake.receive(delivered)).resolves.toMatchObject({ outcome: 'admitted' });
  });

  it('drops a test event, another account, another platform, a message without a text, a standby one', async () => {
    const { intake } = intakeOf();
    const cases: [unknown, string][] = [
      [{ id: 'e', event: 'webhook.test', test: true, message: 'a test' }, 'unused-event'],
      [{ id: 'e', event: 'account.connected' }, 'malformed'],
      [received({ account: { accountId: 'someone-else' } }), 'other-session'],
      [received({}, { platform: 'facebook' }), 'unused-event'],
      [received({}, { text: null }), 'unused-event'],
      [received({}, { text: null, attachments: [] }), 'unused-event'],
      [received({ metadata: { standby: true } }), 'unused-event'],
    ];
    for (const [body, reason] of cases) {
      await expect(intake.receive(delivery(body))).resolves.toMatchObject({
        outcome: 'dropped',
        reason,
      });
    }
  });

  it('keeps a reply from the phone, names the customer from the conversation, drops the API’s echo', async () => {
    const { intake } = intakeOf();
    await expect(intake.receive(delivery(sent()))).resolves.toMatchObject({
      outcome: 'admitted',
      sourceId: 'evt-2',
      event: 'message.sent',
      payload: { address: 'zernio:conv-1', username: 'listed.user' },
    });
    await expect(intake.receive(delivery(sent({ sentVia: 'api' })))).resolves.toEqual({
      outcome: 'dropped',
      event: 'message.sent',
      reason: 'echo',
    });
  });

  it('logs only the names of the fields of a form it does not read', async () => {
    const { intake, warnings } = intakeOf();
    const reception = await intake.receive(
      delivery({ id: 'e', event: 'message.received', message: { text: 'secret text' } }),
    );
    expect(reception).toMatchObject({ outcome: 'dropped', reason: 'malformed' });
    expect(JSON.stringify(warnings)).not.toContain('secret text');
  });

  it('keeps a voice message, a photo, a photo with its caption and a video: no attachment is dropped (stage 9, part 3)', async () => {
    const { intake } = intakeOf();
    const audio = {
      type: 'audio',
      mimeType: 'audio/mp4',
      url: 'https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=1',
    };
    const image = { type: 'image', url: 'https://scontent.cdninstagram.com/v/t51/1.jpg' };
    const video = { type: 'video', url: 'https://video.cdninstagram.com/v/1.mp4' };

    for (const [message, kept] of [
      [
        { text: null, attachments: [audio] },
        { text: '', attachments: [audio] },
      ],
      [
        { text: '', attachments: [image] },
        { text: '', attachments: [{ type: 'image', url: image.url }] },
      ],
      [{ text: 'Вот такой номер', attachments: [image] }, { text: 'Вот такой номер' }],
      [{ text: null, attachments: [video] }, { attachments: [{ type: 'video', url: video.url }] }],
      [
        { text: null, attachments: [{ type: 'share', originalType: 'story_mention', url: null }] },
        { attachments: [{ type: 'story_mention' }] },
      ],
    ] as const) {
      const reception = await intake.receive(delivery(received({}, message)));
      expect(reception).toMatchObject({ outcome: 'admitted', payload: kept });
    }
  });
});
