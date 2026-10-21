import { describe, expect, it } from 'vitest';
import type { QueueService } from '../../queue/queue.module.js';
import type { WahaClient } from './waha-client.js';
import type { WahaEventReader } from './waha-events.js';
import { WahaGateway } from './waha-gateway.js';
import { chatIdOfAddress } from './waha-ids.js';
import type { WhatsAppContacts } from './whatsapp-contacts.js';

const LID = '123456789012345';

/** A customer known by its LID alone («Отвечать всем», stage 6, part 5): its chat is the LID's. */
describe('the chat of an address', () => {
  it('is <number>@c.us for a number, and the chat of a LID as it is', () => {
    expect(chatIdOfAddress('996555000111')).toBe('996555000111@c.us');
    expect(chatIdOfAddress(`${LID}@lid`)).toBe(`${LID}@lid`);
  });

  it('is where the gateway reads, types and sends to', async () => {
    const calls: [string, unknown][] = [];
    const client = new Proxy(
      {},
      {
        get:
          (_target, name: string) =>
          (...args: unknown[]) => {
            calls.push([name, args[0]]);
            return Promise.resolve(undefined);
          },
      },
    ) as WahaClient;
    const gateway = new WahaGateway(
      client,
      {} as WahaEventReader,
      {} as WhatsAppContacts,
      {} as QueueService,
    );
    const message = {
      messageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10',
      externalId: '3EB0AABBCCDDEEFF0011',
      numbers: [`${LID}@lid`],
      text: 'Есть тур в Анталью',
    };

    await gateway.prepare(message, AbortSignal.timeout(5_000));
    await gateway.send(message, AbortSignal.timeout(5_000));

    expect(calls.map(([name, chat]) => [name, typeof chat === 'string' ? chat : 'text'])).toEqual([
      ['sendSeen', `${LID}@lid`],
      ['startTyping', `${LID}@lid`],
      ['stopTyping', `${LID}@lid`],
      ['sendText', 'text'],
      ['presence', 'offline'],
    ]);
    expect((calls[3]![1] as { chatId: string }).chatId).toBe(`${LID}@lid`);
  });
});
