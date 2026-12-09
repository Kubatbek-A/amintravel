import type { PriorityHotelReading } from '@amin/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BOOKING_STATES_CACHE_MS, BookingReadingStates } from './booking-reading-states.js';

const READ: PriorityHotelReading = {
  state: 'read',
  photos: 12,
  rooms: 4,
  readAt: '2026-12-08T19:10:00.000Z',
  attemptedAt: '2026-12-08T19:10:00.000Z',
};

/** The states of the reading of the hotels of the list kept a minute (stage 10, part 82). */
describe('the states of the reading of the hotels of the list', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads them once a minute for every page of the list; a failure gives none and is not kept', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-09T10:00:00Z') });
    const states = vi.fn(() =>
      Promise.resolve({
        waiting: 0,
        links: { total: 1, linked: 1, waiting: 0, searched: 0, unmatched: 0 },
        hotels: new Map([['h1', READ]]),
      }),
    );
    const warn = vi.fn();
    const service = new BookingReadingStates({ states }, { warn });

    expect((await service.of()).get('h1')).toEqual(READ);
    await service.of();
    vi.advanceTimersByTime(BOOKING_STATES_CACHE_MS - 1);
    await service.of();
    expect(states).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    await service.of();
    expect(states).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(BOOKING_STATES_CACHE_MS);
    states.mockRejectedValueOnce(new Error('the database is gone'));
    expect((await service.of()).size).toBe(0);
    expect(warn).toHaveBeenCalledWith(expect.anything(), 'booking reading states not read');
    // Not kept: the next asks again.
    expect((await service.of()).get('h1')).toEqual(READ);
    expect(states).toHaveBeenCalledTimes(4);
  });
});
