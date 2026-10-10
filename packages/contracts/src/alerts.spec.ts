import { describe, expect, it } from 'vitest';
import { AlertsResponseSchema } from './alerts.js';

describe('the alerts contracts', () => {
  it('takes the kind of an alert and its times, and nothing of the account', () => {
    expect(
      AlertsResponseSchema.parse({
        alerts: [
          {
            channel: 'whatsapp',
            kind: 'restricted',
            since: null,
            until: '2026-10-11T08:00:00.000Z',
            reason: null,
            me: { id: '996700000000@c.us' },
          },
        ],
        heldMessages: 2,
      }),
    ).toEqual({
      alerts: [
        {
          channel: 'whatsapp',
          kind: 'restricted',
          since: null,
          until: '2026-10-11T08:00:00.000Z',
          reason: null,
        },
      ],
      heldMessages: 2,
    });
  });

  it('refuses a kind or a reason nobody knows', () => {
    const alert = { channel: 'whatsapp', since: null, until: null };
    expect(
      AlertsResponseSchema.safeParse({
        alerts: [{ ...alert, kind: 'banned', reason: null }],
        heldMessages: 0,
      }).success,
    ).toBe(false);
    expect(
      AlertsResponseSchema.safeParse({
        alerts: [{ ...alert, kind: 'restarted', reason: 'boredom' }],
        heldMessages: 0,
      }).success,
    ).toBe(false);
  });
});
