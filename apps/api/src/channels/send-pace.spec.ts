import { describe, expect, it } from 'vitest';
import { INSTAGRAM_MIN_GAP_MS, paceOfChannel, SEND_PACE } from './send-pace.js';

describe('the pace of a channel (stage 9, part 3)', () => {
  it('keeps two seconds at least between two messages of a conversation of Instagram', () => {
    const none = { ...SEND_PACE, gapMs: 0, gapJitterMs: 0 };

    expect(INSTAGRAM_MIN_GAP_MS).toBe(2_000);
    expect(paceOfChannel('instagram', none).gapMs).toBe(2_000);
    expect(paceOfChannel('instagram', SEND_PACE).gapMs).toBe(5_000);
    expect(paceOfChannel('whatsapp', none)).toEqual(none);
  });
});
