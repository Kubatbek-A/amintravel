import { describe, expect, it } from 'vitest';
import {
  ChannelSendError,
  MediaUnavailableError,
  type OutgoingMessage,
} from '../channel-gateway.js';
import { Secret } from '../../config/secret.js';
import { ZernioCallError, ZernioClient } from './zernio-client.js';
import { ZERNIO_ECHO_WINDOW_MS, ZernioGateway } from './zernio-gateway.js';

const signal = AbortSignal.timeout(5_000);

function gatewayOf(fail?: (call: number) => Error | undefined) {
  const calls: {
    conversationId: string;
    text?: string;
    image?: string;
    key: string;
    humanAgent?: boolean;
  }[] = [];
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
      sendImage: (conversationId, image, options) => {
        calls.push({
          conversationId,
          image,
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

describe('a document through Zernio (stage 10, part 99)', () => {
  it('sends none: the refusal is lasting, nothing goes', async () => {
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
    expect(error).toBeInstanceOf(ChannelSendError);
    expect(error.message).toMatch(/no document/u);
    expect(calls).toEqual([]);
  });
});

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
    expect(calls.every(({ text }) => Buffer.byteLength(text!, 'utf8') <= 1_000)).toBe(true);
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
      [new ZernioCallError('send', 429), { retryable: true, rateLimited: true }],
      [new ZernioCallError('send', 409), { retryable: true, rateLimited: false }],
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

  it('refuses a contact with no conversation', async () => {
    const { gateway, calls } = gatewayOf();
    await expect(sendError(gateway, message({ numbers: ['12345'] }))).resolves.toMatchObject({
      retryable: false,
    });
    expect(calls).toEqual([]);
  });

  describe('a photo (part 5l)', () => {
    const image = { url: 'https://a/b.jpg', mimeType: 'image/jpeg' };

    it('goes by its address, and its caption as a text after it', async () => {
      const { gateway, calls } = gatewayOf();

      await gateway.send(message({ text: 'Deluxe Room', image }), signal);

      expect(calls).toEqual([
        { conversationId: 'conv-1', image: 'https://a/b.jpg', key: 'ig-1:0' },
        { conversationId: 'conv-1', text: 'Deluxe Room', key: 'ig-1:1' },
      ]);
    });

    it('needs no caption', async () => {
      const { gateway, calls } = gatewayOf();

      await gateway.send(message({ text: '', image }), signal);

      expect(calls).toEqual([
        { conversationId: 'conv-1', image: 'https://a/b.jpg', key: 'ig-1:0' },
      ]);
    });

    it('goes with the tag of a person, like the text', async () => {
      const { gateway, calls } = gatewayOf();

      await gateway.send(message({ text: '', image, humanAgent: true }), signal);

      expect(calls).toEqual([
        { conversationId: 'conv-1', image: 'https://a/b.jpg', key: 'ig-1:0', humanAgent: true },
      ]);
    });

    it('fails like a text when Zernio refuses it, and the caption does not go', async () => {
      const busy = gatewayOf(() => new ZernioCallError('send a message', 429));
      await expect(sendError(busy.gateway, message({ image }))).resolves.toMatchObject({
        retryable: true,
      });
      expect(busy.calls).toHaveLength(1);

      const silent = gatewayOf(() => new ZernioCallError('send a message', undefined));
      await expect(sendError(silent.gateway, message({ image }))).resolves.toMatchObject({
        retryable: false,
        outcomeUnknown: true,
      });
    });

    it('is not sent again when the caption fails after it', async () => {
      const { gateway } = gatewayOf((call) =>
        call === 2 ? new ZernioCallError('send a message', 429) : undefined,
      );

      await expect(sendError(gateway, message({ image }))).resolves.toMatchObject({
        retryable: false,
        outcomeUnknown: true,
      });
    });
  });
});

describe('the Zernio client', () => {
  it('sends a photo by its address, as an image, without a text', async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const client = new ZernioClient({
      apiKey: new Secret('key'),
      accountId: () => Promise.resolve('account-1'),
      fetch: (url, init) => {
        seen.push({ url: url as string, init: init! });
        return Promise.resolve(new Response('{}', { status: 200 }));
      },
    });

    await client.sendImage(
      'conv/1',
      'https://a/b.jpg',
      { idempotencyKey: 'ig-1:0', humanAgent: true },
      signal,
    );

    expect(seen).toHaveLength(1);
    expect(seen[0]!.url).toBe('https://zernio.com/api/v1/inbox/conversations/conv%2F1/messages');
    expect(seen[0]!.init.headers).toMatchObject({ 'Idempotency-Key': 'ig-1:0' });
    expect(JSON.parse(seen[0]!.init.body as string)).toEqual({
      accountId: 'account-1',
      attachmentUrl: 'https://a/b.jpg',
      attachmentType: 'image',
      messagingType: 'MESSAGE_TAG',
      messageTag: 'HUMAN_AGENT',
    });
  });

  describe('a voice message or a photo of the customer (stage 9, part 3)', () => {
    const inbound = (attachments: unknown[], text = '') => ({
      id: 'event-5',
      event: 'message.received',
      payload: {
        address: 'zernio:conv-1',
        platformMessageId: 'mid-5',
        text,
        sentAt: 1_000,
        attachments,
      },
    });
    const AUDIO = {
      type: 'audio',
      mimeType: 'audio/mp4',
      url: 'https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=1',
    };
    const IMAGE = { type: 'image', url: 'https://scontent.cdninstagram.com/v/t51/1.jpg' };

    it('reads a voice message, a photo with its caption, a video and a share by their kinds', async () => {
      const { gateway } = gatewayOf();
      const one = async (attachments: unknown[], text = '') =>
        (
          (await gateway.interpret(inbound(attachments, text)))[0] as {
            message: Record<string, unknown>;
          }
        ).message;

      expect(await one([AUDIO])).toMatchObject({
        type: 'audio',
        text: null,
        attachments: [{ mimeType: 'audio/mp4' }],
      });
      expect(await one([IMAGE], 'Такой номер')).toMatchObject({
        type: 'image',
        text: 'Такой номер',
        attachments: [{}],
      });
      expect(await one([{ type: 'sticker', url: IMAGE.url }])).toMatchObject({ type: 'image' });
      // Not read: the turn sees its mark and asks for a text.
      expect(
        await one([{ type: 'video', url: 'https://video.cdninstagram.com/1.mp4' }]),
      ).toMatchObject({
        type: 'video',
        text: null,
      });
      expect(await one([{ type: 'story_mention' }])).toMatchObject({ type: 'other' });
      expect(
        await one([{ type: 'video', url: 'https://video.cdninstagram.com/1.mp4' }]),
      ).not.toHaveProperty('attachments');
    });

    it('fetches the file of the CDN of Instagram, without a redirect, and nothing from elsewhere', async () => {
      const asked: { url: string; redirect: string | undefined }[] = [];
      const gateway = new ZernioGateway(
        { sendText: () => Promise.resolve(), sendImage: () => Promise.resolve() },
        Date.now,
        (url, init) => {
          asked.push({ url, redirect: init.redirect });
          return Promise.resolve(
            new Response('voice', { status: 200, headers: { 'content-type': 'audio/mp4' } }),
          );
        },
      );

      const file = await gateway.fetchMedia(inbound([AUDIO]), 0, signal);
      expect(file.mimeType).toBe('audio/mp4');
      expect(asked).toEqual([{ url: AUDIO.url, redirect: 'error' }]);
      for (const url of [
        'http://lookaside.fbsbx.com/a',
        'https://127.0.0.1/a',
        'https://evil.example/fbsbx.com',
        'https://fbsbx.com.evil.example/a',
        'https://evilcdninstagram.com/a',
        'https://cdninstagram.com.evil.io/a',
        'https://cdninstagram.com@evil.example/a',
        'https://lookaside.fbsbx.com:8443/a',
        'https://[::1]/a',
        'https://xn--cdninstagram-xyz.com/a',
        // Zernio's docs give Instagram's files as Meta's CDN links only (stage 9, part 3 review).
        'https://media.zernio.com/a.ogg',
      ]) {
        await expect(
          gateway.fetchMedia(inbound([{ type: 'audio', url }]), 0, signal),
        ).rejects.toBeInstanceOf(MediaUnavailableError);
      }
      await expect(gateway.fetchMedia(inbound([AUDIO]), 1, signal)).rejects.toBeInstanceOf(
        MediaUnavailableError,
      );
    });

    it('takes a gone file and a page instead of a file for a file that is not there', async () => {
      for (const response of [
        new Response('', { status: 404 }),
        new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } }),
      ]) {
        const gateway = new ZernioGateway(
          { sendText: () => Promise.resolve(), sendImage: () => Promise.resolve() },
          Date.now,
          () => Promise.resolve(response),
        );
        await expect(gateway.fetchMedia(inbound([AUDIO]), 0, signal)).rejects.toBeInstanceOf(
          MediaUnavailableError,
        );
      }
    });
  });
});
