import { describe, expect, it } from 'vitest';
import { isHistory, LIVE_MESSAGE_LAG_MS } from './waha-events.js';

/** The link of 2026-10-15: the number was linked again at 19:40:31 (UTC). */
const LINKED = new Date('2026-10-15T19:40:31.059Z');
const at = (time: string) => new Date(`2026-10-15T${time}Z`);

/** Whether a message is history the account had before the number was linked (stage 5, part 6c). */
describe('a message written before the number was linked', () => {
  it('is history when it came after the link: WhatsApp brings the chats to a new link', () => {
    expect(isHistory(at('19:35:13'), LINKED, at('19:40:40'))).toBe(true);
  });

  it('is no history when it came while the earlier link worked, and the queue read it late', () => {
    // Written at 19:35:13, stored a second later, read at 19:45:48 (2026-10-15): it was lost.
    expect(isHistory(at('19:35:13'), LINKED, at('19:35:14.022'))).toBe(false);
  });

  it('is history when it came before the moment was recorded, long after it was written', () => {
    expect(isHistory(at('18:00:00'), LINKED, at('19:40:00'))).toBe(true);
    expect(isHistory(at('19:29:59'), LINKED, at('19:40:00'))).toBe(true);
    expect(isHistory(at('19:30:00'), LINKED, at('19:40:00'))).toBe(false);
    expect(LIVE_MESSAGE_LAG_MS).toBe(10 * 60_000);
  });

  it('is never a message of the second of the link or later, whenever it came', () => {
    expect(isHistory(at('19:40:31'), LINKED, at('19:41:00'))).toBe(false);
    expect(isHistory(at('19:45:00'), LINKED, at('19:30:00'))).toBe(false);
  });
});
