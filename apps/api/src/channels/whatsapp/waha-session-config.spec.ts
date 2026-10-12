import { describe, expect, it } from 'vitest';
import { Secret } from '../../config/secret.js';
import { WAHA_EVENTS } from './waha-intake.js';
import { wahaSessionConfig } from './waha-session-config.js';

const KEY = 'test-webhook-key-0123456789abcdef0123';

describe('the configuration of the WAHA session', () => {
  const config = wahaSessionConfig({
    url: 'http://web:3000/api/webhooks/whatsapp',
    hmacKey: new Secret(KEY),
  });

  it('keeps statuses, groups, channels and broadcast lists away from the webhook', () => {
    expect(config['ignore']).toEqual({
      status: true,
      groups: true,
      channels: true,
      broadcast: true,
    });
  });

  it('signs one webhook to the web service with the events the intake reads, retried', () => {
    expect(config['webhooks']).toEqual([
      {
        url: 'http://web:3000/api/webhooks/whatsapp',
        events: [
          'message.any',
          'message.ack',
          'message.edited',
          'message.revoked',
          'message.reaction',
          'session.status',
        ],
        hmac: { key: KEY },
        retries: { policy: 'exponential', delaySeconds: 2, attempts: 5 },
      },
    ]);
    expect((config['webhooks'] as { events: string[] }[])[0]!.events).toEqual([...WAHA_EVENTS]);
  });

  it("names the device after the platform and keeps the address book (the owner's decision of 2026-10-12), but no groups nor labels", () => {
    expect(config['client']).toEqual({ deviceName: 'Amin', browserName: 'Chrome' });
    expect(config['gows']).toEqual({
      storage: { messages: true, chats: true, contacts: true, groups: false, labels: false },
    });
  });

  it('carries no metadata: WAHA would repeat it in every webhook', () => {
    expect(Object.keys(config).sort()).toEqual(['client', 'gows', 'ignore', 'webhooks']);
  });
});
