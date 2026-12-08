import { describe, expect, it } from 'vitest';
import type { SettingKey } from '@amin/contracts';
import { HotelJobs } from './hotel-jobs.js';
import { NIGHT_PAGES_LIMIT } from './hotel-links.js';

/*
 * The night of the hotels (stage 10, part 49 — the task of 01.12: the searches of the links were 91 %
 * of the AI's money, 50 a night of 4127 hotels nobody was shown): the searches of the night are
 * `hotels.bookingNightly`, not half the daily limit.
 */
describe('the night of the hotels', () => {
  it('queues as many searches of links as the setting of the night says, after the sync', async () => {
    const asked: number[] = [];
    const order: string[] = [];
    const values: Partial<Record<SettingKey, unknown>> = {
      'hotels.bookingNightly': 7,
      'hotels.bookingDailyLimit': 100,
      'hotels.bookingPhotos': true,
    };
    let failing = false;
    const lines: string[] = [];
    const jobs = new HotelJobs(
      {} as never,
      {} as never,
      {
        run: () => {
          order.push('sync');
          return Promise.resolve({ pages: 0 } as never);
        },
      } as never,
      {
        queueBackfill: (limit: number) => {
          order.push('night');
          asked.push(limit);
          return Promise.resolve(limit);
        },
        queuePageBackfill: (limit: number) => {
          order.push('pages');
          asked.push(limit);
          return Promise.resolve(0);
        },
      } as never,
      {
        queueSearches: (limit: number) => {
          order.push('list');
          asked.push(limit);
          if (failing) return Promise.reject(new Error('no catalog'));
          return Promise.resolve({ queued: limit });
        },
      } as never,
      { get: (key: SettingKey) => Promise.resolve(values[key]) } as never,
      { warn: (_fields: object, line: string) => lines.push(line) } as never,
    );

    await jobs.sync();
    // Then the hotels of the agency's list waiting for their page at Booking.com, shown or not
    // (stage 10, part 76), the daily limit of them; then the pages at Kompas of the hotels shown and
    // not read (stage 10, part 61).
    expect(order).toEqual(['sync', 'night', 'list', 'pages']);
    expect(asked).toEqual([7, 100, NIGHT_PAGES_LIMIT]);

    values['hotels.bookingNightly'] = 0;
    await jobs.sync();
    expect(asked).toEqual([7, 100, NIGHT_PAGES_LIMIT, 0, 100, NIGHT_PAGES_LIMIT]);

    // The reading of the photos off: the hotels of the list wait for it.
    values['hotels.bookingPhotos'] = false;
    order.length = 0;
    await jobs.sync();
    expect(order).toEqual(['sync', 'night', 'pages']);

    // A failure of the list is a line: the pages at Kompas are read all the same.
    values['hotels.bookingPhotos'] = true;
    failing = true;
    order.length = 0;
    await jobs.sync();
    expect(order).toEqual(['sync', 'night', 'list', 'pages']);
    expect(lines).toEqual(['booking link searches of the list not queued']);
  });
});
