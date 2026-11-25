import { describe, expect, it } from 'vitest';
import {
  INSTAGRAM_MIN_GAP_MS,
  LIST_PART_GAP_MS,
  listPartPace,
  paceOfChannel,
  SEND_PACE,
} from './send-pace.js';

describe('the pace of a channel (stage 9, part 3)', () => {
  it('keeps two seconds at least between two messages of a conversation of Instagram', () => {
    const none = { ...SEND_PACE, gapMs: 0, gapJitterMs: 0 };

    expect(INSTAGRAM_MIN_GAP_MS).toBe(2_000);
    expect(paceOfChannel('instagram', none).gapMs).toBe(2_000);
    expect(paceOfChannel('instagram', SEND_PACE).gapMs).toBe(5_000);
    expect(paceOfChannel('whatsapp', none)).toEqual(none);
  });
});

describe('the pace of a part of a list after its first (stage 10, part 32b)', () => {
  it('keeps the limits of the number and the contact, a pause of 1.5 s without its random part and no typing', () => {
    const part = listPartPace(SEND_PACE);

    expect(LIST_PART_GAP_MS).toBe(1_500);
    expect(part).toEqual({
      perMinute: SEND_PACE.perMinute,
      perContactHour: SEND_PACE.perContactHour,
      gapMs: 1_500,
      gapJitterMs: 0,
    });
    // Instagram's limit stands: two seconds at least.
    expect(paceOfChannel('instagram', part).gapMs).toBe(INSTAGRAM_MIN_GAP_MS);
    expect(paceOfChannel('whatsapp', part).gapMs).toBe(1_500);
  });
});
