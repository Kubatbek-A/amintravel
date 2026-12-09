import { describe, expect, it } from 'vitest';
import { passProgress } from './booking-photo-reading.js';

/** How far the pass reading now is (stage 10, part 82). */
describe('the progress of the pass of the reading', () => {
  it('counts the pages tried of those and the hotels due, within the limit of a night', () => {
    const at = new Date('2026-12-08T19:00:00Z');
    expect(passProgress(at, 40, 146, 400)).toEqual({
      startedAt: '2026-12-08T19:00:00.000Z',
      done: 40,
      of: 186,
    });
    // More due than the night takes: the night's limit.
    expect(passProgress(at, 40, 500, 400).of).toBe(400);
    // Past the limit (an administrator lowered it): what was tried.
    expect(passProgress(at, 40, 10, 30).of).toBe(40);
  });
});
