import { describe, expect, it } from 'vitest';
import type { QueueService } from '../../queue/queue.module.js';
import type { PresenceTarget } from '../channel-gateway.js';
import { WahaCallError, type WahaClient } from './waha-client.js';
import type { WahaEventReader } from './waha-events.js';
import { WahaGateway } from './waha-gateway.js';
import type { WhatsAppContacts } from './whatsapp-contacts.js';

const NUMBER = '996555000333';
const CHAT = `${NUMBER}@c.us`;
const TARGET: PresenceTarget = {
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11',
  numbers: [NUMBER, '996555000444'],
};
const signal = AbortSignal.timeout(5_000);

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
          return new Promise((resolve) =>
            resolve(answer === undefined ? undefined : answer(...args)),
          );
        },
    },
  ) as WahaClient;
  const gateway = new WahaGateway(
    client,
    {} as WahaEventReader,
    {} as WhatsAppContacts,
    {} as QueueService,
  );
  return { gateway, calls };
}

const rejecting = (error: Error) => () => {
  throw error;
};

describe("the presence of WhatsApp's gateway during the AI's turn", () => {
  it('reads the chat, types, and stops typing to go offline, to the first listed number', async () => {
    const { gateway, calls } = gatewayOver();

    await gateway.presence(TARGET, 'read', signal);
    await gateway.presence(TARGET, 'typing', signal);
    await gateway.presence(TARGET, 'paused', signal);

    expect(calls).toEqual([
      ['sendSeen', CHAT],
      ['startTyping', CHAT],
      ['stopTyping', CHAT],
      ['presence', 'offline'],
    ]);
  });

  it('stops typing although WAHA does not take the presence offline', async () => {
    const { gateway, calls } = gatewayOver({
      presence: rejecting(new WahaCallError('set the presence', 500)),
    });

    await expect(gateway.presence(TARGET, 'paused', signal)).resolves.toBeUndefined();
    expect(calls.map(([name]) => name)).toEqual(['stopTyping', 'presence']);
  });

  it('fails when WAHA does not show typing: the turn logs it and goes on', async () => {
    const { gateway } = gatewayOver({
      startTyping: rejecting(new WahaCallError('start typing', 502)),
    });

    await expect(gateway.presence(TARGET, 'typing', signal)).rejects.toBeInstanceOf(WahaCallError);
  });
});
