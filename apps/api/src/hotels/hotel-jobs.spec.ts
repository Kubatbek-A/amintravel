import { describe, expect, it } from 'vitest';
import type { SettingKey } from '@amin/contracts';
import { HotelJobs } from './hotel-jobs.js';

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
    };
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
      } as never,
      { get: (key: SettingKey) => Promise.resolve(values[key]) } as never,
      {} as never,
    );

    await jobs.sync();
    expect(order).toEqual(['sync', 'night']);
    expect(asked).toEqual([7]);

    values['hotels.bookingNightly'] = 0;
    await jobs.sync();
    expect(asked).toEqual([7, 0]);
  });
});
