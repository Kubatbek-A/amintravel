import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import type { QueueService } from '../../queue/queue.module.js';
import {
  ChannelSendError,
  MediaUnavailableError,
  type OutgoingMessage,
} from '../channel-gateway.js';
import { WahaCallError, type WahaClient } from './waha-client.js';
import type { WahaEventReader } from './waha-events.js';
import { WahaGateway } from './waha-gateway.js';
import type { WhatsAppContacts } from './whatsapp-contacts.js';

const NUMBER = '996555000111';
const CHAT = `${NUMBER}@c.us`;
const signal = AbortSignal.timeout(5_000);
const MESSAGE: OutgoingMessage = {
  messageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10',
  externalId: '3EB0AABBCCDDEEFF0011',
  numbers: [NUMBER, '996555000222'],
  text: 'Есть тур в Анталью',
};

/** WAHA's client as a list of the calls made, each answered by `answers` or nothing. */
function gatewayOver(
  answers: Partial<Record<keyof WahaClient, (...args: unknown[]) => unknown>> = {},
) {
  const calls: [string, ...unknown[]][] = [];
  const client = new Proxy(
    {},
    {
      get:
        (_target, name: string) =>
        (...args: unknown[]) => {
          calls.push([name, ...args.filter((arg) => !(arg instanceof AbortSignal))]);
          const answer = answers[name as keyof WahaClient];
          // A throw of the answer is the promise's rejection, as for an async call.
          return new Promise((resolve) =>
            resolve(answer === undefined ? undefined : answer(...args)),
          );
        },
    },
  ) as WahaClient;
  const marked: Date[] = [];
  const forgotten: Date[] = [];
  const queued: unknown[] = [];
  const contacts = {
    markConnected: (at: Date) => Promise.resolve(void marked.push(at)),
    forgetBefore: (at: Date) => Promise.resolve(void forgotten.push(at)),
  };
  const queue = {
    enqueue: (...args: unknown[]) => Promise.resolve(void queued.push(args)),
  };
  const gateway = new WahaGateway(
    client,
    {} as WahaEventReader,
    contacts as unknown as WhatsAppContacts,
    queue as unknown as QueueService,
  );
  return { gateway, calls, marked, forgotten, queued };
}

const rejecting = (error: Error) => () => {
  throw error;
};

describe('the gateway of WhatsApp (WAHA)', () => {
  it('reads the chat, then types, to the first listed number', async () => {
    const { gateway, calls } = gatewayOver();

    await gateway.prepare(MESSAGE, signal);

    expect(calls).toEqual([
      ['sendSeen', CHAT],
      ['startTyping', CHAT],
    ]);
  });

  it('stops typing, sends the text with the id given before, and goes offline', async () => {
    const { gateway, calls } = gatewayOver();

    await gateway.send(MESSAGE, signal);

    expect(calls).toEqual([
      ['stopTyping', CHAT],
      ['sendText', { chatId: CHAT, text: MESSAGE.text, id: MESSAGE.externalId }],
      ['presence', 'offline'],
    ]);
  });

  it("quotes the message a reply answers by its id in the chat, the customer's or ours", async () => {
    const { gateway, calls } = gatewayOver();

    await gateway.send({ ...MESSAGE, replyTo: { externalId: '3EB0CC', fromMe: false } }, signal);
    await gateway.send({ ...MESSAGE, replyTo: { externalId: '3EB0DD', fromMe: true } }, signal);

    expect(calls.filter(([name]) => name === 'sendText')).toEqual([
      [
        'sendText',
        {
          chatId: CHAT,
          text: MESSAGE.text,
          id: MESSAGE.externalId,
          replyTo: `false_${CHAT}_3EB0CC`,
        },
      ],
      [
        'sendText',
        {
          chatId: CHAT,
          text: MESSAGE.text,
          id: MESSAGE.externalId,
          replyTo: `true_${CHAT}_3EB0DD`,
        },
      ],
    ]);
  });

  it('sends the text even when typing could not be stopped nor the presence set', async () => {
    const { gateway, calls } = gatewayOver({
      stopTyping: rejecting(new WahaCallError('stop typing', 500)),
      presence: rejecting(new WahaCallError('set the presence', 500)),
    });

    await gateway.send(MESSAGE, signal);

    expect(calls.map(([name]) => name)).toEqual(['stopTyping', 'sendText', 'presence']);
  });

  it.each([
    [422, 'WAHA refused the message: HTTP 422', false, false],
    [401, 'WAHA refused the message: HTTP 401', false, false],
    [429, 'WAHA did not take the message: HTTP 429', true, false],
    [408, 'WAHA did not take the message: HTTP 408', false, true],
    [500, 'WAHA did not take the message: HTTP 500', false, true],
  ])(
    'fails a send answered %i, saying whether another attempt may help or the outcome is unknown',
    async (status, text, retryable, outcomeUnknown) => {
      const { gateway } = gatewayOver({
        sendText: rejecting(new WahaCallError('send the message', status)),
      });

      const failure = await gateway.send(MESSAGE, signal).catch((error: unknown) => error);

      expect(failure).toBeInstanceOf(ChannelSendError);
      expect(failure).toMatchObject({ message: text, retryable, outcomeUnknown });
    },
  );

  it.each([
    [463, 'timelock'],
    [475, 'capping'],
  ] as const)(
    'calls a send answered %i a restriction of WhatsApp, neither lasting nor of unknown outcome',
    async (status, restriction) => {
      const { gateway } = gatewayOver({
        sendText: rejecting(new WahaCallError('send the message', status)),
      });

      await expect(gateway.send(MESSAGE, signal)).rejects.toMatchObject({
        message: `WhatsApp restricts messages to new contacts: HTTP ${status}`,
        retryable: false,
        outcomeUnknown: false,
        restriction,
      });
    },
  );

  it('stops typing and goes offline for a reply that will not go, at the first listed number', async () => {
    const { gateway, calls } = gatewayOver();

    await gateway.abandon({ messageId: MESSAGE.messageId, numbers: MESSAGE.numbers }, signal);

    expect(calls).toEqual([
      ['stopTyping', CHAT],
      ['presence', 'offline'],
    ]);
  });

  it('calls a send WAHA did not answer one of unknown outcome, never to be sent again', async () => {
    const { gateway } = gatewayOver({
      sendText: rejecting(new WahaCallError('send the message', undefined, new Error('x'))),
    });

    await expect(gateway.send(MESSAGE, signal)).rejects.toMatchObject({
      message: 'WAHA did not answer',
      retryable: false,
      outcomeUnknown: true,
    });
  });

  it('calls a send that ran into its deadline one of unknown outcome', async () => {
    const aborted = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    const { gateway } = gatewayOver({
      sendText: rejecting(new WahaCallError('send the message', undefined, aborted)),
    });

    await expect(gateway.send(MESSAGE, signal)).rejects.toMatchObject({ outcomeUnknown: true });
  });

  it('gives the id of a new message in its canonical form', async () => {
    const answers = [`true_${CHAT}_3EB0AA11`, '3EB0BB22', 'not an id'];
    const { gateway } = gatewayOver({ newMessageId: () => answers.shift() });

    expect(await gateway.newMessageId(signal)).toBe('3EB0AA11');
    expect(await gateway.newMessageId(signal)).toBe('3EB0BB22');
    await expect(gateway.newMessageId(signal)).rejects.toThrow(
      'WAHA gave a message id of another form',
    );
  });

  it('fetches the file of a message by its chat and its id, as WAHA gave them', async () => {
    const stream = Readable.from([Buffer.from('photo')]);
    const { gateway, calls } = gatewayOver({
      mediaUrlOf: () => 'http://waha:3000/api/files/default/3EB0AA.jpeg',
      file: () => ({ stream, mimeType: 'image/jpeg', size: 5 }),
    });
    const id = `false_${CHAT}_3EB0AA`;

    const file = await gateway.fetchMedia(
      {
        id: 'e',
        event: 'message.any',
        payload: { payload: { id, from: CHAT, to: 'me@c.us', fromMe: false } },
      },
      0,
      signal,
    );

    expect(file).toEqual({ stream, mimeType: 'image/jpeg', size: 5 });
    expect(calls).toEqual([
      ['mediaUrlOf', CHAT, id],
      ['file', 'http://waha:3000/api/files/default/3EB0AA.jpeg'],
    ]);
  });

  it('fetches the file of a customer GOWS names by LID, with no `to` (seen on the live number)', async () => {
    const lidChat = '44123456789012@lid';
    const id = `false_${lidChat}_3EB0CC`;
    const stream = Readable.from([Buffer.from('voice')]);
    const { gateway, calls } = gatewayOver({
      mediaUrlOf: () => 'http://waha:3000/api/files/default/3EB0CC.oga',
      file: () => ({ stream, mimeType: 'audio/ogg' }),
    });

    const file = await gateway.fetchMedia(
      {
        id: 'e',
        event: 'message.any',
        payload: { payload: { id, from: lidChat, to: null, fromMe: false } },
      },
      0,
      signal,
    );

    expect(file).toEqual({ stream, mimeType: 'audio/ogg' });
    expect(calls[0]).toEqual(['mediaUrlOf', lidChat, id]);
  });

  it('fetches the file of our own message by the chat its id names, `to` empty or none', async () => {
    const id = `true_${CHAT}_3EB0DD`;
    const { gateway, calls } = gatewayOver({
      mediaUrlOf: () => 'http://waha:3000/api/files/default/3EB0DD.jpeg',
      file: () => ({ stream: Readable.from([Buffer.from('photo')]) }),
    });

    for (const to of [null, '', undefined]) {
      await gateway.fetchMedia(
        {
          id: 'e',
          event: 'message.any',
          payload: { payload: { id, from: '996700000001@c.us', to, fromMe: true } },
        },
        0,
        signal,
      );
    }

    expect(calls.filter(([name]) => name === 'mediaUrlOf')).toEqual([
      ['mediaUrlOf', CHAT, id],
      ['mediaUrlOf', CHAT, id],
      ['mediaUrlOf', CHAT, id],
    ]);
  });

  it('says the file is gone when WAHA has it no longer, or the event names none', async () => {
    const { gateway } = gatewayOver({ mediaUrlOf: () => null });
    const event = {
      id: 'e',
      event: 'message.any',
      payload: { payload: { id: 'false_x@c.us_3EB0', from: CHAT, to: 'me', fromMe: false } },
    };

    await expect(gateway.fetchMedia(event, 0, signal)).rejects.toBeInstanceOf(
      MediaUnavailableError,
    );
    await expect(gateway.fetchMedia(event, 1, signal)).rejects.toBeInstanceOf(
      MediaUnavailableError,
    );
    await expect(
      gateway.fetchMedia({ id: 'e', event: 'message.any', payload: {} }, 0, signal),
    ).rejects.toBeInstanceOf(MediaUnavailableError);
    // Our own message whose `to` is empty and whose id names no chat: no chat to ask about.
    await expect(
      gateway.fetchMedia(
        {
          id: 'e',
          event: 'message.any',
          payload: { payload: { id: '3EB0EE', from: CHAT, to: null, fromMe: true } },
        },
        0,
        signal,
      ),
    ).rejects.toThrow('the event names no file of WAHA');
  });

  it('keeps the moment the session works and asks for the listed numbers to be resolved', async () => {
    const { gateway, marked, queued } = gatewayOver();
    const at = new Date('2026-10-10T08:00:00Z');

    await gateway.connected(at);

    expect(marked).toEqual([at]);
    expect(queued).toEqual([
      [expect.objectContaining({ name: 'whatsapp.contacts' }), {}, { singletonKey: 'whatsapp' }],
    ]);
  });

  it('goes offline once the session works, so the phone of the owner keeps its notifications', async () => {
    const { gateway, calls } = gatewayOver();

    await gateway.connected(new Date('2026-10-10T08:00:00Z'));

    expect(calls).toEqual([['presence', 'offline']]);
  });

  it('keeps the moment the session works when the presence cannot be set', async () => {
    const { gateway, marked, queued } = gatewayOver({
      presence: rejecting(new WahaCallError('set the presence', 500)),
    });
    const at = new Date('2026-10-10T08:00:00Z');

    await expect(gateway.connected(at)).resolves.toBeUndefined();

    expect(marked).toEqual([at]);
    expect(queued).toHaveLength(1);
  });

  it('forgets what it knew of the number once the session waits for a QR code again', async () => {
    const { gateway, forgotten } = gatewayOver();
    const at = new Date('2026-10-10T09:00:00Z');

    await gateway.unpaired(at);

    expect(forgotten).toEqual([at]);
  });
});

describe('the PDF of the program of an excursion tour (stage 10, part 99)', () => {
  it('sends a file by its address with its name, the caption and the id given before', async () => {
    const { gateway, calls } = gatewayOver();

    await gateway.send(
      {
        ...MESSAGE,
        text: 'Программа тура «Великолепный век»',
        document: {
          url: 'https://amin.example/api/excursion-files/d1',
          mimeType: 'application/pdf',
          fileName: 'Великолепный век - программа.pdf',
        },
      },
      signal,
    );

    expect(calls).toEqual([
      ['stopTyping', CHAT],
      [
        'sendFile',
        {
          chatId: CHAT,
          id: MESSAGE.externalId,
          url: 'https://amin.example/api/excursion-files/d1',
          mimeType: 'application/pdf',
          fileName: 'Великолепный век - программа.pdf',
          caption: 'Программа тура «Великолепный век»',
        },
      ],
      ['presence', 'offline'],
    ]);
  });
});

describe('a photo of a hotel (stage 6, part 5c)', () => {
  it('sends an image by its address with the caption and the id given before, after stopping typing', async () => {
    const { gateway, calls } = gatewayOver();

    await gateway.send(
      {
        ...MESSAGE,
        text: 'Sunny Bay Resort 4*',
        image: { url: 'https://kompastour.com/useruploads/hotels/h1.jpg', mimeType: 'image/jpeg' },
      },
      signal,
    );

    expect(calls).toEqual([
      ['stopTyping', CHAT],
      [
        'sendImage',
        {
          chatId: CHAT,
          id: MESSAGE.externalId,
          url: 'https://kompastour.com/useruploads/hotels/h1.jpg',
          mimeType: 'image/jpeg',
          caption: 'Sunny Bay Resort 4*',
        },
      ],
      ['presence', 'offline'],
    ]);
  });
});
