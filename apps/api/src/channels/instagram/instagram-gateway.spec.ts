import { describe, expect, it } from 'vitest';
import {
  ChannelEventShapeError,
  ChannelSendError,
  MediaUnavailableError,
  type OutgoingMessage,
} from '../channel-gateway.js';
import { InstagramCallError } from './instagram-client.js';
import { InstagramGateway, INSTAGRAM_NO_ANSWER } from './instagram-gateway.js';

const PERSON = '1234567890123456';
const signal = AbortSignal.timeout(5_000);

function gatewayOf(fail?: (call: number) => Error | undefined) {
  const calls: string[] = [];
  const respond = (call: string) => {
    calls.push(call);
    const error = fail?.(calls.length);
    return error === undefined ? Promise.resolve() : Promise.reject(error);
  };
  const gateway = new InstagramGateway({
    sendText: (igsid, text) => respond(`text ${igsid} ${text}`),
    sendImage: (igsid, url) => respond(`image ${igsid} ${url}`),
  });
  return { gateway, calls };
}

const message = (overrides: Partial<OutgoingMessage> = {}): OutgoingMessage => ({
  messageId: 'message-1',
  externalId: 'ig-1',
  numbers: [PERSON],
  text: 'Здравствуйте!',
  ...overrides,
});

const sendError = async (gateway: InstagramGateway, outgoing = message()) =>
  (await gateway.send(outgoing, signal).catch((error: unknown) => error)) as ChannelSendError;

describe('the Instagram gateway', () => {
  it('reads each kept item as a message of the customer', async () => {
    const { gateway } = gatewayOf();
    const updates = await gateway.interpret({
      id: 'event-1',
      event: 'messages',
      payload: {
        object: 'instagram',
        entry: [
          {
            id: '178',
            messaging: [
              {
                sender: { id: PERSON },
                recipient: { id: '178' },
                timestamp: 1_790_000_000_000,
                message: { mid: 'mid-1', text: 'Привет', reply_to: { mid: 'mid-0' } },
                aminUsername: 'second.account',
              },
            ],
          },
        ],
      },
    });

    expect(updates).toEqual([
      {
        kind: 'inbound',
        message: {
          channel: 'instagram',
          identities: [
            { kind: 'instagram', externalId: PERSON },
            { kind: 'instagram_username', externalId: 'second.account' },
          ],
          name: 'second.account',
          externalId: 'mid-1',
          type: 'text',
          text: 'Привет',
          occurredAt: new Date(1_790_000_000_000),
          replyTo: 'mid-0',
        },
      },
    ]);
  });

  it('refuses an event of a form it does not read', async () => {
    const { gateway } = gatewayOf();

    await expect(
      gateway.interpret({ id: 'event-2', event: 'messages', payload: { entry: [{}] } }),
    ).rejects.toBeInstanceOf(ChannelEventShapeError);
    await expect(
      gateway.interpret({ id: 'event-3', event: 'other', payload: { entry: [] } }),
    ).rejects.toBeInstanceOf(ChannelEventShapeError);
  });

  it('gives its own ids to outgoing messages', async () => {
    const { gateway } = gatewayOf();

    expect(await gateway.newMessageId()).toMatch(/^ig-[0-9a-f-]{36}$/);
  });

  it('calls nothing of Meta before a reply: no "read", no "typing…"', async () => {
    const { gateway, calls } = gatewayOf();
    await gateway.prepare();

    expect(calls).toEqual([]);
  });

  it('sends no document (stage 10, part 99): the refusal is lasting, nothing goes', async () => {
    const { gateway, calls } = gatewayOf();
    const error = await sendError(
      gateway,
      message({
        text: 'Программа тура',
        document: {
          url: 'https://amin.example/api/excursion-files/d1',
          mimeType: 'application/pdf',
          fileName: 'программа.pdf',
        },
      }),
    );
    expect(error.message).toMatch(/no document/u);
    expect(calls).toEqual([]);
  });

  it('sends a long text in parts, in order, and a photo before its caption', async () => {
    const { gateway, calls } = gatewayOf();
    await gateway.send(message({ text: `${'а'.repeat(400)}\n\n${'б'.repeat(400)}` }), signal);
    await gateway.send(
      message({
        text: 'Отель',
        image: { url: 'https://example.com/a.jpg', mimeType: 'image/jpeg' },
      }),
      signal,
    );

    expect(calls).toEqual([
      `text ${PERSON} ${'а'.repeat(400)}`,
      `text ${PERSON} ${'б'.repeat(400)}`,
      `image ${PERSON} https://example.com/a.jpg`,
      `text ${PERSON} Отель`,
    ]);
  });

  it.each([
    [190, undefined, false, /access token/],
    [10, 2534022, false, /24-hour window is closed/],
    [200, undefined, false, /role on it/],
    [551, undefined, false, /not receiving/],
    [613, undefined, true, /rate/],
    [4, undefined, true, /rate/],
    [100, 2534014, false, /refused the message: HTTP 400, code 100\/2534014/],
  ])('maps Meta code %s/%s to a send error', async (code, subcode, retryable, reason) => {
    const { gateway } = gatewayOf(() => new InstagramCallError('send a text', 400, code, subcode));
    const error = await sendError(gateway);

    expect(error).toBeInstanceOf(ChannelSendError);
    expect(error.retryable).toBe(retryable);
    expect(error.outcomeUnknown).toBe(false);
    // Meta's limit (stage 9, part 3): the sender waits 30 s, 2 min, 10 min, not five quick retries.
    expect(error.rateLimited).toBe(retryable);
    expect(error.message).toMatch(reason);
    expect(error.message).not.toContain(PERSON);
  });

  it.each([
    ['no answer', new InstagramCallError('send a text', undefined)],
    ['a 5xx', new InstagramCallError('send a text', 503)],
    ['an error of another kind', new Error(`socket closed for ${PERSON}`)],
  ])('takes %s for an unknown outcome', async (_name, failure) => {
    const { gateway } = gatewayOf(() => failure);
    const error = await sendError(gateway);

    expect(error.outcomeUnknown).toBe(true);
    expect(error.retryable).toBe(false);
    expect(error.message).not.toContain(PERSON);
    if (_name === 'no answer') expect(error.message).toBe(INSTAGRAM_NO_ANSWER);
  });

  it('never sends again once a part went: any later failure is an unknown outcome', async () => {
    const { gateway, calls } = gatewayOf((call) =>
      call === 2 ? new InstagramCallError('send a text', 400, 613) : undefined,
    );
    const error = await sendError(
      gateway,
      message({ text: `${'а'.repeat(400)}\n\n${'б'.repeat(400)}` }),
    );

    expect(calls).toHaveLength(2);
    expect(error.outcomeUnknown).toBe(true);
    expect(error.retryable).toBe(false);
  });

  it('has no files', async () => {
    const { gateway } = gatewayOf();

    await expect(gateway.fetchMedia()).rejects.toBeInstanceOf(MediaUnavailableError);
  });
});
