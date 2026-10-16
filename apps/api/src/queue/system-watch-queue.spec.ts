import { describe, expect, it } from 'vitest';
import {
  APP_QUEUES,
  APP_SCHEDULES,
  QUEUE_DEFAULTS,
  SYSTEM_WATCH_CRON,
  SYSTEM_WATCH_KEY,
  SYSTEM_WATCH_QUEUE,
  systemWatchQueue,
} from './queues.js';

/** The queue of the alerts of the platform (stage 6, part 2). */
describe('the queue system.watch', () => {
  it('runs one at a time, every minute, without retries, a minute at most', () => {
    expect(systemWatchQueue.name).toBe('system.watch');
    expect(systemWatchQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'exclusive',
      retryLimit: 0,
      expireInSeconds: 60,
    });
    expect(APP_QUEUES).toContain(systemWatchQueue);
    expect(APP_SCHEDULES).toContainEqual({
      queue: SYSTEM_WATCH_QUEUE,
      cron: SYSTEM_WATCH_CRON,
      key: SYSTEM_WATCH_KEY,
    });
    expect(SYSTEM_WATCH_CRON).toBe('* * * * *');
  });
});
