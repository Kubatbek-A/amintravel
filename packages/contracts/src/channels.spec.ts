import { describe, expect, it } from 'vitest';
import { WhatsAppChannelSchema, WhatsAppQrSchema } from './channels.js';

describe('the «Каналы» contracts', () => {
  it('takes the state of the session, and nothing of the account', () => {
    expect(
      WhatsAppChannelSchema.parse({
        // The number of stage 10, part 54.
        account: 1,
        name: 'Основной',
        aiEnabled: true,
        available: true,
        configured: true,
        session: 'WORKING',
        connectedAt: '2026-10-10T08:00:00.000Z',
        me: { id: '996700000000@c.us' },
      }),
    ).toEqual({
      account: 1,
      name: 'Основной',
      aiEnabled: true,
      available: true,
      configured: true,
      session: 'WORKING',
      connectedAt: '2026-10-10T08:00:00.000Z',
    });
    expect(
      WhatsAppChannelSchema.safeParse({
        account: 1,
        name: 'Основной',
        aiEnabled: true,
        available: true,
        configured: true,
        session: 'SLEEPING',
        connectedAt: null,
      }).success,
    ).toBe(false);
  });

  it('takes a QR code only as a PNG in a data URL', () => {
    expect(
      WhatsAppQrSchema.safeParse({ image: 'data:image/png;base64,iVBORw0KGgo=' }).success,
    ).toBe(true);
    for (const image of [
      'data:image/svg+xml;base64,PHN2Zz4=',
      'https://waha.example/qr.png',
      'data:image/png;base64,<script>',
      `data:image/png;base64,${'A'.repeat(200_000)}`,
    ]) {
      expect(WhatsAppQrSchema.safeParse({ image }).success).toBe(false);
    }
  });
});
