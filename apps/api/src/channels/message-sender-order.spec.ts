import { describe, expect, it } from 'vitest';
import { ORDER_WAIT_LONGEST_MS, ORDER_WAIT_MS, orderWait } from './message-sender.js';

/** How often a reply looks again for an earlier one of its conversation (stage 3, part 7; m4). */
describe('the wait for the order of a conversation', () => {
  it('looks again in 2 s while a reply has waited little', () => {
    expect(orderWait(0)).toBe(ORDER_WAIT_MS);
    expect(orderWait(3_000)).toBe(ORDER_WAIT_MS);
    expect(ORDER_WAIT_MS).toBe(2_000);
  });

  it('looks again less often the longer it waited, and at least every 15 s', () => {
    expect(orderWait(10_000)).toBe(5_000);
    expect(orderWait(20_000)).toBe(10_000);
    expect(orderWait(2 * 60 * 60_000)).toBe(ORDER_WAIT_LONGEST_MS);
    expect(ORDER_WAIT_LONGEST_MS).toBe(15_000);
  });
});
