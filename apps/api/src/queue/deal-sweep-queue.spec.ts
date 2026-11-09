import { describe, expect, it } from 'vitest';
import { WATCHED_QUEUES } from '../system/system-readings.js';
import {
  APP_QUEUES,
  APP_SCHEDULES,
  DEAL_SWEEP_CRON,
  DEAL_SWEEP_KEY,
  DEAL_SWEEP_QUEUE,
  dealSweepQueue,
  QUEUE_DEFAULTS,
} from './queues.js';

/** The queue of the funnel (stage 8, part 2). */
describe('the queue deal.sweep', () => {
  it('runs one at a time, every minute, without retries, a minute at most', () => {
    expect(dealSweepQueue.name).toBe('deal.sweep');
    expect(dealSweepQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'exclusive',
      retryLimit: 0,
      expireInSeconds: 60,
    });
    expect(APP_QUEUES).toContain(dealSweepQueue);
    expect(APP_SCHEDULES).toContainEqual({
      queue: DEAL_SWEEP_QUEUE,
      cron: DEAL_SWEEP_CRON,
      key: DEAL_SWEEP_KEY,
    });
    expect(DEAL_SWEEP_CRON).toBe('* * * * *');
  });

  it('is watched by the alert queue_stuck', () => {
    expect(WATCHED_QUEUES).toContain(DEAL_SWEEP_QUEUE);
  });
});
