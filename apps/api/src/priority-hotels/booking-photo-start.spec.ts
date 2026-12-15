import type { HotelPhotoLinksRun } from '@amin/contracts';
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
  /** Stage 10, part 76: what the search of the links of the list answers; `fail` — it throws. */
  links?: Partial<HotelPhotoLinksRun> | 'fail';
  /** Stage 10, part 78: the hotels of the list due for a reading now. */
  waitingHotels?: number;
  /** «Запросы к Booking.com» (stage 10, part 108); on unless said. */
  requests?: boolean;
}) {
  const sent: { queue: string; options: object }[] = [];
  const lines: string[] = [];
  let searches = 0;
  const start = new BookingPhotoStart(
    {
      enqueue: (queue: { name: string }, _data: object, jobOptions: object) => {
        if (options.failing) return Promise.reject(new Error('no queue'));
        sent.push({ queue: queue.name, options: jobOptions });
        return Promise.resolve(options.queued === undefined ? 'job-1' : options.queued);
      },
    } as never,
    {
      current: (key: string) =>
        Promise.resolve(
          key === 'hotels.bookingRequests' ? (options.requests ?? true) : (options.enabled ?? true),
        ),
    } as never,
    { hadBrowser: () => Promise.resolve(options.readBefore ?? false) },
    { waiting: () => Promise.resolve(options.waitingHotels ?? 0) },
    {
      run: () => {
        searches += 1;
        if (options.links === 'fail') return Promise.reject(new Error('no catalog'));
        return Promise.resolve({ ...LINKS, ...options.links });
      },
    },
    {
      NODE_ENV: options.env ?? 'production',
      AMIN_RELEASE_CHECK: options.releaseCheck ?? false,
    },
    {
      info: (_fields: object, line: string) => lines.push(line),
      warn: (_fields: object, line: string) => lines.push(line),
    } as never,
  );
  return { start, sent, lines, searches: () => searches };
}

/** The numbers of a search of the links of the list that put some in the queue. */
const LINKS: HotelPhotoLinksRun = {
  status: 'queued',
  total: 377,
  linked: 3,
  waiting: 340,
  searched: 4,
  unmatched: 30,
  queued: 340,
  reading: 'queued',
};

/**
 * The first reading of the pages of Booking.com (stage 10, part 72 — the owner: «не ночью а когда
 * закончишь эти задачи»): put in the queue at the start of the worker while no night has opened a page;
 * once, by the queue's own rule; never with the reading off, in the tests or in the check of
 * a release.
 */
describe('the first reading of Booking.com at the start of the worker', () => {
  it('puts nothing in the queue while «Запросы к Booking.com» is off (stage 10, part 108)', async () => {
    const { start, sent, searches } = started({ requests: false, waitingHotels: 5 });

    expect(await start.firstPass()).toBe('skipped');
    expect(await start.linksPass()).toBe('skipped');
    expect(sent).toEqual([]);
    expect(searches()).toBe(0);
  });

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

  it('after any start puts a reading of the hotels due, a few minutes later, with the key of the night: once, by the queue’s rule (stage 10, part 78)', async () => {
    const { start, sent, lines } = started({ readBefore: true, waitingHotels: 186 });
    expect(await start.firstPass()).toBe('queued');
    expect(sent).toEqual([
      {
        queue: BOOKING_PHOTOS_QUEUE,
        options: { singletonKey: BOOKING_PHOTOS_KEY, startAfter: BOOKING_START_DELAY_SECONDS },
      },
    ]);
    expect(lines).toEqual(['booking reading of the hotels waiting queued at the start']);
    // One waits or runs already: none more.
    expect(
      await started({ readBefore: true, waitingHotels: 1, queued: null }).start.firstPass(),
    ).toBe('already');
    // At the start of the worker, before the searches of the links.
    const booted = started({ readBefore: true, waitingHotels: 3 });
    await booted.start.onApplicationBootstrap();
    expect(booted.lines).toEqual([
      'booking reading of the hotels waiting queued at the start',
      'booking link searches of the list queued at the start',
    ]);
    // None due, or the reading off: nothing.
    for (const options of [
      { readBefore: true, waitingHotels: 0 },
      { readBefore: true, waitingHotels: 5, enabled: false },
    ]) {
      const quiet = started(options);
      expect(await quiet.start.firstPass()).toBe('skipped');
      expect(quiet.sent).toEqual([]);
    }
  });

  it('puts nothing once a night opened a page and no hotel is due, nor with the reading off', async () => {
    for (const options of [{ readBefore: true }, { enabled: false }]) {
      const { start, sent } = started(options);
      expect(await start.firstPass()).toBe('skipped');
      expect(sent).toEqual([]);
    }
  });

  it('does nothing at the start in the tests or in the check of a release; a failure is a line', async () => {
    for (const options of [{ env: 'test' as const }, { releaseCheck: true }]) {
      const { start, sent, searches } = started(options);
      await start.onApplicationBootstrap();
      expect(sent).toEqual([]);
      expect(searches()).toBe(0);
    }
    const { start, lines } = started({ failing: true, links: { queued: 0, reading: null } });
    await start.onApplicationBootstrap();
    expect(lines).toEqual(['booking first reading not queued; the night will read']);
  });

  it('searches the pages at Booking.com of the hotels of the list waiting for one at every start while the reading is on, the first reading or not (stage 10, part 76)', async () => {
    const { start, lines, searches } = started({ readBefore: true });
    await start.onApplicationBootstrap();
    expect(searches()).toBe(1);
    expect(lines).toEqual(['booking link searches of the list queued at the start']);
    expect(await start.linksPass()).toBe('queued');

    // Nothing waits, the search off or no limit: nothing to say.
    for (const links of [
      { queued: 0, reading: null },
      { status: 'off' as const, queued: 0, reading: null },
    ]) {
      const quiet = started({ readBefore: true, links });
      expect(await quiet.start.linksPass()).toBe('skipped');
      expect(quiet.lines).toEqual([]);
    }
    // The reading off: the hotels of the list wait for it.
    const off = started({ enabled: false });
    await off.start.onApplicationBootstrap();
    expect(off.searches()).toBe(0);

    // A failure is a line; the worker starts all the same.
    const failing = started({ links: 'fail' });
    await failing.start.onApplicationBootstrap();
    expect(failing.lines).toEqual([
      'booking first reading queued',
      'booking link searches of the list not queued at the start; the night will',
    ]);
  });
});
