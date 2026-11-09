import { describe, expect, it } from 'vitest';
import { ChannelSendError, type OutgoingMessage } from '../channel-gateway.js';
import { ZernioCallError } from './zernio-client.js';
import { ZERNIO_ECHO_WINDOW_MS, ZernioGateway } from './zernio-gateway.js';

const signal = AbortSignal.timeout(5_000);

function gatewayOf(fail?: (call: number) => Error | undefined) {
  const calls: { conversationId: string; text: string; key: string; humanAgent?: boolean }[] = [];
  let clock = 1_000_000;
  const gateway = new ZernioGateway(
    {
      sendText: (conversationId, text, options) => {
        calls.push({
          conversationId,
          text,
          key: options.idempotencyKey,
          ...(options.humanAgent === true ? { humanAgent: true } : {}),
        });
        const error = fail?.(calls.length);
        return error === undefined ? Promise.resolve() : Promise.reject(error);
      },
    },
    () => clock,
  );
  return { gateway, calls, advance: (ms: number) => (clock += ms) };
}

const message = (overrides: Partial<OutgoingMessage> = {}): OutgoingMessage => ({
  messageId: 'message-1',
  externalId: 'ig-1',
  numbers: ['12345', 'zernio:conv-1'],
  text: 'Здравствуйте!',
  ...overrides,
});

const sentEvent = (text: string) => ({
  id: 'event-1',
  event: 'message.sent',
  payload: { address: 'zernio:conv-1', platformMessageId: 'mid-9', text, sentAt: 1_000 },
});

const sendError = async (gateway: ZernioGateway, outgoing = message()) =>
  (await gateway.send(outgoing, signal).catch((error: unknown) => error)) as ChannelSendError;

describe('the Zernio gateway', () => {
  it('reads a customer’s message and a reply from the phone', async () => {
    const { gateway } = gatewayOf();
    await expect(
      gateway.interpret({
        id: 'event-1',
        event: 'message.received',
        payload: {
          address: 'zernio:conv-1',
          platformMessageId: 'mid-1',
          text: 'Привет',
          sentAt: 1_000,
          username: 'listed.user',
          name: 'Listed',
        },
      }),
    ).resolves.toEqual([
      {
        kind: 'inbound',
        message: {
          channel: 'instagram',
          identities: [
            { kind: 'instagram', externalId: 'zernio:conv-1' },
            { kind: 'instagram_username', externalId: 'listed.user' },
          ],
          name: 'Listed',
          externalId: 'mid-1',
          type: 'text',
          text: 'Привет',
          occurredAt: new Date(1_000),
        },
      },
    ]);
    await expect(gateway.interpret(sentEvent('Я менеджер'))).resolves.toMatchObject([
      { kind: 'from-phone', message: { externalId: 'mid-9', text: 'Я менеджер' } },
    ]);
  });

  it('sends the parts to the conversation, each with its own key that stays on a retry', async () => {
    const { gateway, calls } = gatewayOf();
    await gateway.send(message({ text: `${'a'.repeat(600)} ${'b'.repeat(600)}` }), signal);
    expect(calls.map(({ conversationId, key }) => [conversationId, key])).toEqual([
      ['conv-1', 'ig-1:0'],
      ['conv-1', 'ig-1:1'],
    ]);
    expect(calls.every(({ text }) => Buffer.byteLength(text, 'utf8') <= 1_000)).toBe(true);
  });

  it('tags a person’s late text with HUMAN_AGENT, nothing else', async () => {
    const { gateway, calls } = gatewayOf();
    await gateway.send(message(), signal);
    await gateway.send(message({ externalId: 'ig-2', humanAgent: true }), signal);
    expect(calls.map((call) => call.humanAgent)).toEqual([undefined, true]);
  });

  it('does not take the echo of its own send for a manager’s message', async () => {
    const { gateway, advance } = gatewayOf();
    await gateway.send(message({ text: 'Ответ ИИ' }), signal);
    await expect(gateway.interpret(sentEvent('Ответ ИИ'))).resolves.toEqual([]);
    // One echo per sending; the same words later are a person's.
    await expect(gateway.interpret(sentEvent('Ответ ИИ'))).resolves.toHaveLength(1);
    await gateway.send(message({ text: 'Снова' }), signal);
    advance(ZERNIO_ECHO_WINDOW_MS + 1);
    await expect(gateway.interpret(sentEvent('Снова'))).resolves.toHaveLength(1);
  });

  it('maps failures: the key, the add-on, the window, the rate, no answer, a part already sent', async () => {
    const statuses: [Error, Partial<ChannelSendError> & { retryable: boolean }][] = [
      [new ZernioCallError('send', 401), { retryable: false }],
      [new ZernioCallError('send', 403), { retryable: false }],
      [
        new ZernioCallError('send', 403, 'platform_error', 'platform_api_error'),
        { retryable: false },
      ],
      [new ZernioCallError('send', 429), { retryable: true }],
      [new ZernioCallError('send', 503), { retryable: false, outcomeUnknown: true }],
      [new ZernioCallError('send', undefined), { retryable: false, outcomeUnknown: true }],
    ];
    for (const [error, expected] of statuses) {
      const { gateway } = gatewayOf(() => error);
      const failure = await sendError(gateway);
      expect(failure).toBeInstanceOf(ChannelSendError);
      expect(failure).toMatchObject(expected);
    }
    const key = await sendError(gatewayOf(() => new ZernioCallError('send', 401)).gateway);
    expect(key.message).toContain('API key');
    const addOn = await sendError(gatewayOf(() => new ZernioCallError('send', 403)).gateway);
    expect(addOn.message).toContain('add-on');
    const window = await sendError(
      gatewayOf(() => new ZernioCallError('send', 403, 'platform_error')).gateway,
    );
    expect(window.message).toContain('24-hour');
    const { gateway } = gatewayOf((call) =>
      call === 2 ? new ZernioCallError('send', 429) : undefined,
    );
    const partly = await sendError(
      gateway,
      message({ text: `${'a'.repeat(600)} ${'b'.repeat(600)}` }),
    );
    expect(partly).toMatchObject({ retryable: false, outcomeUnknown: true });
  });

  it('refuses a contact with no conversation and a photo', async () => {
    const { gateway, calls } = gatewayOf();
    await expect(sendError(gateway, message({ numbers: ['12345'] }))).resolves.toMatchObject({
      retryable: false,
    });
    await expect(
      sendError(gateway, message({ image: { url: 'https://a/b.jpg', mimeType: 'image/jpeg' } })),
    ).resolves.toMatchObject({ retryable: false });
    expect(calls).toEqual([]);
  });
});
