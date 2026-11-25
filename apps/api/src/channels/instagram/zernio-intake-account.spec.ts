import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { InstagramAccount } from './instagram-account.js';
import { ZernioIntake } from './zernio-intake.js';

const SECRET = 'whsec-0123456789abcdef';
const ACCOUNT = '66b2e19d8c3f5a7e9d0b1c2d';
const ENV = {
  DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin',
  ZERNIO_API_KEY: 'sk-test-0123456789abcdef',
  ZERNIO_WEBHOOK_SECRET: SECRET,
  INSTAGRAM_ALLOWED_USERNAMES: '*',
};

/** The intake over an account of the database `connected` (null — none), and what it was told. */
function intakeOf(connected: string | null = ACCOUNT, connectedAt: Date | null = null) {
  const marked: string[] = [];
  const intake = new ZernioIntake(
    loadConfig(ENV),
    new SettingsService({ load: () => Promise.resolve([]) }, { warn: () => undefined }),
    { warn: () => undefined },
    {
      cachedAccountId: () => Promise.resolve(connected),
      current: () =>
        Promise.resolve(connectedAt === null ? null : ({ connectedAt } as InstagramAccount)),
      markNeedsReconnect: (accountId: string) => {
        marked.push(`reconnect:${accountId}`);
        return Promise.resolve();
      },
      markWorking: (accountId: string) => {
        marked.push(`working:${accountId}`);
        return Promise.resolve();
      },
    },
  );
  return { intake, marked };
}

function delivery(body: unknown) {
  const bytes = Buffer.from(JSON.stringify(body));
  const signature = createHmac('sha256', SECRET).update(bytes).digest('hex');
  return {
    body: bytes,
    header: (name: string) => (name === 'x-zernio-signature' ? signature : undefined),
  };
}

const accountEvent = (event: string, account: Record<string, unknown> = {}) => ({
  id: `evt-${event}`,
  event,
  timestamp: new Date().toISOString(),
  account: {
    accountId: ACCOUNT,
    profileId: 'prof-1',
    platform: 'instagram',
    username: 'agency.kg',
    disconnectionType: 'unintentional',
    reason: 'Token expired',
    ...account,
  },
});

const message = (accountId: string) => ({
  id: 'evt-m',
  event: 'message.received',
  account: { accountId },
  conversation: { participantUsername: 'client' },
  message: {
    conversationId: 'conv-1',
    platform: 'instagram',
    platformMessageId: 'mid-1',
    direction: 'incoming',
    text: 'Здравствуйте',
    sentAt: new Date().toISOString(),
  },
});

/**
 * The account in the webhook (stage 10, part 29): the account of the database, not of the
 * environment, is the only one whose messages are taken in; its `account.disconnected` marks it to
 * be connected again, its `account.connected` lifts that.
 */
describe('the account of Zernio’s events (stage 10, part 29)', () => {
  it('marks the connected account to be connected again when Zernio says it was disconnected', async () => {
    const { intake, marked } = intakeOf();

    const reception = await intake.receive(delivery(accountEvent('account.disconnected')));

    expect(reception).toEqual({
      outcome: 'dropped',
      event: 'account.disconnected',
      reason: 'unused-event',
    });
    expect(marked).toEqual([`reconnect:${ACCOUNT}`]);
  });

  it('lets go a disconnect older than the connection: a late repeat after the account was connected again', async () => {
    const connectedAt = new Date();
    const { intake, marked } = intakeOf(ACCOUNT, connectedAt);
    const older = {
      ...accountEvent('account.disconnected'),
      timestamp: new Date(connectedAt.getTime() - 60_000).toISOString(),
    };

    await expect(intake.receive(delivery(older))).resolves.toMatchObject({
      reason: 'unused-event',
    });
    expect(marked).toEqual([]);

    const newer = { ...older, timestamp: new Date(connectedAt.getTime() + 60_000).toISOString() };
    await intake.receive(delivery(newer));
    expect(marked).toEqual([`reconnect:${ACCOUNT}`]);
  });

  it('marks it working when Zernio says it was connected again', async () => {
    const { intake, marked } = intakeOf();

    await intake.receive(delivery(accountEvent('account.connected')));

    expect(marked).toEqual([`working:${ACCOUNT}`]);
  });

  it('changes nothing for another account, another platform or an event it cannot read', async () => {
    const { intake, marked } = intakeOf();

    await expect(
      intake.receive(delivery(accountEvent('account.disconnected', { accountId: 'other' }))),
    ).resolves.toMatchObject({ reason: 'other-session' });
    await expect(
      intake.receive(delivery(accountEvent('account.disconnected', { platform: 'facebook' }))),
    ).resolves.toMatchObject({ reason: 'unused-event' });
    await expect(
      intake.receive(delivery({ id: 'e', event: 'account.disconnected', account: {} })),
    ).resolves.toMatchObject({ reason: 'malformed' });
    expect(marked).toEqual([]);
  });

  it('takes in the messages of the account of the database only, none while none is connected', async () => {
    await expect(intakeOf().intake.receive(delivery(message(ACCOUNT)))).resolves.toMatchObject({
      outcome: 'admitted',
    });
    await expect(intakeOf('acc-new').intake.receive(delivery(message(ACCOUNT)))).resolves.toEqual({
      outcome: 'dropped',
      event: 'message.received',
      reason: 'other-session',
    });
    await expect(intakeOf(null).intake.receive(delivery(message(ACCOUNT)))).resolves.toEqual({
      outcome: 'dropped',
      event: 'message.received',
      reason: 'other-session',
    });
  });
});
