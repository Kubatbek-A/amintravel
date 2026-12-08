import { describe, expect, it } from 'vitest';
import { BOOKING_PHOTOS_KEY, BOOKING_PHOTOS_QUEUE } from '../queue/queues.js';
import { BOOKING_START_DELAY_SECONDS, BookingPhotoStart } from './booking-photo-start.js';

/** What the start put in the queue, and what it wrote. */
function started(options: {
  enabled?: boolean;
  readBefore?: boolean;
  queued?: string | null;
  failing?: boolean;
  env?: 'production' | 'test';
  releaseCheck?: boolean;
}) {
  const sent: { queue: string; options: object }[] = [];
  const lines: string[] = [];
  const start = new BookingPhotoStart(
    {
      enqueue: (queue: { name: string }, _data: object, jobOptions: object) => {
        if (options.failing) return Promise.reject(new Error('no queue'));
        sent.push({ queue: queue.name, options: jobOptions });
        return Promise.resolve(options.queued === undefined ? 'job-1' : options.queued);
      },
    } as never,
    { current: () => Promise.resolve(options.enabled ?? true) } as never,
    { hadBrowser: () => Promise.resolve(options.readBefore ?? false) },
    {
      NODE_ENV: options.env ?? 'production',
      AMIN_RELEASE_CHECK: options.releaseCheck ?? false,
    },
    {
      info: (_fields: object, line: string) => lines.push(line),
      warn: (_fields: object, line: string) => lines.push(line),
    } as never,
  );
  return { start, sent, lines };
}

/**
 * The first reading of the pages of Booking.com (stage 10, part 72 — the owner: «не ночью а когда
 * закончишь эти задачи»): put in the queue at the start of the worker while no night had a browser
 * to ask; once, by the queue's own rule; never with the reading off, in the tests or in the check of
 * a release.
 */
describe('the first reading of Booking.com at the start of the worker', () => {
  it('puts one reading in the queue, a few minutes later, with the key of the night', async () => {
    const { start, sent, lines } = started({});
    expect(await start.firstPass()).toBe('queued');
    expect(sent).toEqual([
      {
        queue: BOOKING_PHOTOS_QUEUE,
        options: { singletonKey: BOOKING_PHOTOS_KEY, startAfter: BOOKING_START_DELAY_SECONDS },
      },
    ]);
    // The browser starts after the worker in a release: it has the time to.
    expect(BOOKING_START_DELAY_SECONDS).toBe(600);
    expect(lines).toEqual(['booking first reading queued']);
  });

  it('adds nothing when a reading waits or runs already (the queue takes one at a time)', async () => {
    const { start, lines } = started({ queued: null });
    expect(await start.firstPass()).toBe('already');
    expect(lines).toEqual([]);
  });

  it('puts nothing once a night had a browser, nor with the reading off', async () => {
    for (const options of [{ readBefore: true }, { enabled: false }]) {
      const { start, sent } = started(options);
      expect(await start.firstPass()).toBe('skipped');
      expect(sent).toEqual([]);
    }
  });

  it('does nothing at the start in the tests or in the check of a release; a failure is a line', async () => {
    for (const options of [{ env: 'test' as const }, { releaseCheck: true }]) {
      const { start, sent } = started(options);
      await start.onApplicationBootstrap();
      expect(sent).toEqual([]);
    }
    const { start, lines } = started({ failing: true });
    await start.onApplicationBootstrap();
    expect(lines).toEqual(['booking first reading not queued; the night will read']);
  });
});
