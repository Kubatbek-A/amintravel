import { describe, expect, it } from 'vitest';
import { isLateMessage } from './late-message.js';

const NOW = new Date('2026-11-13T12:00:00Z');
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);
const AGES = { whatsapp: 30, instagram: 120 };

/** A message too old for the AI, when it is stored (stage 9, part 3): by its channel's age. */
describe('a late message of a customer', () => {
  it('is late in WhatsApp past 30 minutes, in Instagram past 120', () => {
    expect(isLateMessage('whatsapp', ago(29), AGES, NOW)).toBe(false);
    expect(isLateMessage('whatsapp', ago(40), AGES, NOW)).toBe(true);
    // The audit of 2026-11-13: three questions came 52 minutes late, and none was answered.
    expect(isLateMessage('instagram', ago(52), AGES, NOW)).toBe(false);
    expect(isLateMessage('instagram', ago(130), AGES, NOW)).toBe(true);
  });
});
