import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { SystemAlertKind } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { BookingPhotoNightRow } from '../db/schema.js';
import type { BookingPage } from '../hotels/booking-page.js';
import type { Finding } from '../system/system-rules.js';
import {
  type BookingBrowser,
  type BookingBrowserConnect,
  BookingBrowserGoneError,
} from './booking-browser.js';
import {
  BOOKING_NIGHT_PAUSE_MS,
  BookingNight,
  type BookingNightOptions,
  sleepFor,
} from './booking-night.js';
import type { BookingPhotoHotel } from './booking-photo-hotels.js';
import {
  badNightsInRow,
  type BookingNightRecord,
  browserDownInRow,
} from './booking-photo-nights.js';
import type { BookingPhotosResult, HotelPhotoFolder } from './booking-photos-ingest.js';

/** A page saved by the probe of 2026-12-08, as the browser gives it. */
const sample = (name: string) =>
  gunzipSync(
    readFileSync(
      new URL(`../../../../docs/discovery/booking-probe/samples/${name}.html.gz`, import.meta.url),
    ),
  ).toString('utf8');
const DUBAI = sample('01-ae');
const BELEK = sample('08-tr');
const PHU_QUOC = sample('10-vn');
const CHECK = '<html><body><h1>Подтвердите, что вы не робот</h1></body></html>';
const EMPTY = '<html><body>Страница не найдена</body></html>';

const hotel = (n: number): BookingPhotoHotel => ({
  hotelId: `hotel-${n}`,
  name: `Hotel ${n}`,
  country: 'ОАЭ',
  pageUrl: `https://www.booking.com/hotel/ae/hotel-${n}.ru.html`,
  attemptedAt: null,
});

const result = (outcome: BookingPhotosResult['outcome'], rooms = 0): BookingPhotosResult => ({
  outcome,
  rooms,
  roomsGone: 0,
  roomPhotos: rooms * 3,
  kinds: outcome === 'ok' ? { hotel: 2, pool: 1 } : {},
  fetched: outcome === 'ok' ? rooms * 3 + 3 : 0,
  reused: 0,
  removed: 0,
  asked: outcome === 'ok' ? 1 : 0,
  skipped: {},
  folderFull: false,
});

/** Everything around the night, faked: the browser, the hotels due, the intake, the store, the alerts. */
function setUp(options: {
  pages: Record<string, string | Error | { html: string; status: number; lastStatus: number }>;
  due?: BookingPhotoHotel[];
  on?: boolean;
  connect?: 'none' | 'fails';
  nights?: Partial<BookingPhotoNightRow>[];
  folder?: HotelPhotoFolder;
  limitMs?: number;
  sleep?: BookingNightOptions['sleep'];
  ingestFails?: string[];
  failedFails?: string[];
  /** The reading is switched off by an administrator after this many openings. */
  switchOffAfterOpens?: number;
  /** «Запросы к Booking.com» (stage 10, part 108); on unless said. */
  requests?: boolean;
}) {
  const opened: string[] = [];
  const slept: number[] = [];
  const taken: { hotelId: string; state: BookingPage['state'] }[] = [];
  const failed: { hotelId: string; outcome: string }[] = [];
  const alerts = new Map<SystemAlertKind, Finding>();
  const lines: string[] = [];
  const state = { on: options.on ?? true, closed: 0, swept: 0, switchedOff: 0 };
  const nights: Partial<BookingPhotoNightRow>[] = [...(options.nights ?? [])];
  const recorded: BookingNightRecord[] = [];

  const browser: BookingBrowser = {
    open: (url, signal) =>
      at(() => {
        signal.throwIfAborted();
        opened.push(url);
        const page = options.pages[url];
        if (page instanceof Error) throw page;
        if (options.switchOffAfterOpens === opened.length) state.on = false;
        if (typeof page === 'object') return { ...page, finalUrl: url };
        return { html: page ?? EMPTY, finalUrl: url, status: 200, lastStatus: 200 };
      }),
    close: () =>
      at(() => {
        state.closed += 1;
      }),
  };
  const connect: BookingBrowserConnect | null =
    options.connect === 'none'
      ? null
      : () =>
          at(() => {
            if (options.connect === 'fails') throw new Error('connect ECONNREFUSED browser:3000');
            return browser;
          });
  const due = options.due ?? Object.keys(options.pages).map((_, index) => hotel(index + 1));
  const log = (message: string) => lines.push(message);

  const night = new BookingNight(
    connect,
    { due: () => at(() => due) },
    {
      ingest: (hotelId, _url, page, _fetch, ingestOptions) =>
        at(() => {
          ingestOptions?.signal?.throwIfAborted();
          if (options.ingestFails?.includes(hotelId)) throw new Error('database gone');
          taken.push({ hotelId, state: page.state });
          if (page.state === 'hotel') return result('ok', page.rooms.length);
          return result(page.state);
        }),
      failed: (hotelId, _url, outcome) =>
        at(() => {
          if (options.failedFails?.includes(hotelId)) throw new Error('database gone');
          failed.push({ hotelId, outcome });
        }),
      sweep: () =>
        at(() => {
          state.swept += 1;
          return { hotels: 0, photos: 0 };
        }),
      folder: () => at(() => options.folder ?? { usedBytes: 10, limitBytes: 1000, alert: false }),
    },
    {
      recent: (limit) => at(() => nights.slice(0, limit) as BookingPhotoNightRow[]),
      record: (night) =>
        at(() => {
          recorded.push(night);
          nights.unshift(night);
        }),
      switchOff: () =>
        at(() => {
          const was = state.on;
          state.on = false;
          state.switchedOff += 1;
          return was;
        }),
    },
    {
      open: (kind, finding) =>
        at(() => {
          if (alerts.has(kind)) return false;
          alerts.set(kind, finding);
          return true;
        }),
      seen: (kind, finding) =>
        at(() => {
          alerts.set(kind, finding);
        }),
      resolve: (kind) => at(() => alerts.delete(kind)),
    },
    {
      current: (key: string) =>
        at(() => (key === 'hotels.bookingRequests' ? (options.requests ?? true) : state.on)),
      invalidate: () => undefined,
    },
    {
      sleep:
        options.sleep ??
        ((ms, signal) =>
          at(() => {
            signal.throwIfAborted();
            slept.push(ms);
          })),
      pauseMs: BOOKING_NIGHT_PAUSE_MS,
      limitMs: options.limitMs ?? 90 * 60_000,
      fetchPhoto: () => () => at(() => new Uint8Array()),
      now: () => new Date('2026-12-09T19:00:00Z'),
    },
    { info: (_f, m) => log(m), warn: (_f, m) => log(m), error: (_f, m) => log(m) },
  );
  return { night, opened, slept, taken, failed, alerts, lines, state, nights, recorded };
}

/** Answers `work` as an async fake would, a throw a rejection. */
const at = <T>(work: () => T): Promise<T> => Promise.resolve().then(work);

const pagesOf = (
  ...htmls: (string | Error | { html: string; status: number; lastStatus: number })[]
) => Object.fromEntries(htmls.map((html, index) => [hotel(index + 1).pageUrl, html]));

/**
 * The night of the photos of Booking.com (stage 10, part 70; task 12, items 8, 9, 17): a browser
 * faked over the pages of the probe; the intake, the store of the nights and the alerts faked.
 */
describe('the night of the photos of Booking.com', () => {
  it('reads the hotels one at a time, 30 seconds apart, and takes each page in', async () => {
    const run = setUp({ pages: pagesOf(DUBAI, BELEK, PHU_QUOC) });

    const outcome = await run.night.run();

    expect(run.opened).toEqual([1, 2, 3].map((n) => hotel(n).pageUrl));
    expect(run.slept).toEqual([BOOKING_NIGHT_PAUSE_MS, BOOKING_NIGHT_PAUSE_MS]);
    expect(run.taken).toEqual([
      { hotelId: 'hotel-1', state: 'hotel' },
      { hotelId: 'hotel-2', state: 'hotel' },
      { hotelId: 'hotel-3', state: 'hotel' },
    ]);
    expect(outcome).toMatchObject({
      outcome: 'done',
      verdict: 'good',
      stopped: null,
      queued: 3,
      opened: 3,
      ok: 3,
    });
    // The types of rooms of the three pages (part 68): 7, 15 and 13.
    expect(run.recorded[0]).toMatchObject({ verdict: 'good', rooms: 35, roomPhotos: 105 });
    expect(run.recorded[0]!.kinds).toEqual({ hotel: 6, pool: 3 });
    expect(run.state.closed).toBe(1);
    expect(run.state.swept).toBe(1);
    expect(run.lines).toContain('booking night done');
  });

  it('stops at a check «не робот»: no other hotel is opened, the night is bad', async () => {
    const run = setUp({ pages: pagesOf(DUBAI, CHECK, BELEK, PHU_QUOC) });

    const outcome = await run.night.run();

    expect(run.opened).toEqual([hotel(1).pageUrl, hotel(2).pageUrl]);
    expect(run.taken.map((one) => one.state)).toEqual(['hotel', 'check']);
    expect(outcome).toMatchObject({ verdict: 'bad', stopped: 'check', checks: 1, opened: 2 });
    expect(run.state.closed).toBe(1);
    expect(run.state.swept).toBe(1);
  });

  it('switches the reading off after three bad nights in a row, with an alert', async () => {
    const before = [{ verdict: 'bad' as const, switchedOff: false }];
    const second = setUp({ pages: pagesOf(CHECK), nights: before });
    expect(await second.night.run()).toMatchObject({ verdict: 'bad', switchedOff: false });
    expect(second.state.switchedOff).toBe(0);

    // A night with nothing to read and one without a browser count neither way.
    const third = setUp({
      pages: pagesOf(CHECK),
      nights: [
        { verdict: 'idle', switchedOff: false },
        { verdict: 'no_browser', switchedOff: false },
        ...second.nights,
      ],
    });
    expect(await third.night.run()).toMatchObject({ verdict: 'bad', switchedOff: true });
    expect(third.state.on).toBe(false);
    expect(third.alerts.get('booking_reading_off')).toEqual({ code: 'check', value: 3 });
    expect(third.recorded[0]!.switchedOff).toBe(true);

    // Off: nothing opened.
    const off = setUp({ pages: pagesOf(DUBAI), on: false, nights: third.nights });
    expect(await off.night.run()).toEqual({ outcome: 'off' });
    expect(off.opened).toEqual([]);

    // Switched on again by an administrator: the alert closes, the count starts anew.
    const again = setUp({ pages: pagesOf(CHECK), nights: third.nights });
    again.alerts.set('booking_reading_off', { code: 'check', value: 3 });
    expect(await again.night.run()).toMatchObject({ verdict: 'bad', switchedOff: false });
    expect(again.alerts.has('booking_reading_off')).toBe(false);
    expect(badNightsInRow(again.nights as BookingPhotoNightRow[])).toBe(1);
  });

  it('counts the bad nights from the last good one', async () => {
    const run = setUp({
      pages: pagesOf(EMPTY, EMPTY, DUBAI),
      nights: [
        { verdict: 'bad', switchedOff: false },
        { verdict: 'good', switchedOff: false },
        { verdict: 'bad', switchedOff: false },
      ],
    });

    expect(await run.night.run()).toMatchObject({ verdict: 'bad', switchedOff: false });
    expect(run.state.on).toBe(true);
    expect(run.alerts.size).toBe(0);
    // A good night ends the count.
    expect(
      badNightsInRow([
        { verdict: 'good', switchedOff: false },
        { verdict: 'bad', switchedOff: false },
        { verdict: 'bad', switchedOff: false },
      ]),
    ).toBe(0);
  });

  it('calls a night bad when more than half of the pages opened gave nothing', async () => {
    // Two of three: bad.
    const bad = setUp({ pages: pagesOf(EMPTY, new Error('net::ERR_TIMED_OUT'), DUBAI) });
    expect(await bad.night.run()).toMatchObject({
      verdict: 'bad',
      opened: 3,
      ok: 1,
      failed: 1,
      unknown: 1,
    });
    // Half: good.
    const half = setUp({ pages: pagesOf(EMPTY, DUBAI) });
    expect(await half.night.run()).toMatchObject({ verdict: 'good', unknown: 1, ok: 1 });
  });

  it('stops at an answer of Booking that blocks (403), as at a check', async () => {
    const blocked = { html: '<html>Request blocked</html>', status: 403, lastStatus: 403 };
    const run = setUp({ pages: pagesOf(DUBAI, blocked, BELEK, PHU_QUOC) });

    const outcome = await run.night.run();

    expect(run.opened).toEqual([hotel(1).pageUrl, hotel(2).pageUrl]);
    expect(run.taken.map((one) => one.state)).toEqual(['hotel', 'check']);
    expect(outcome).toMatchObject({ verdict: 'bad', stopped: 'check', checks: 1 });
  });

  it('does not lose the night when a page that did not open cannot be recorded', async () => {
    const run = setUp({
      pages: pagesOf(new Error('page.goto: Timeout'), DUBAI),
      failedFails: ['hotel-1'],
    });

    const outcome = await run.night.run();

    expect(run.opened).toHaveLength(2);
    expect(run.lines).toContain('booking page not recorded');
    expect(outcome).toMatchObject({ outcome: 'done', opened: 2, ok: 1, failed: 1 });
    expect(run.recorded).toHaveLength(1);
  });

  it('stops the night, not bad, when an administrator switches the reading off meanwhile', async () => {
    const run = setUp({ pages: pagesOf(DUBAI, BELEK, PHU_QUOC), switchOffAfterOpens: 1 });

    const outcome = await run.night.run();

    expect(run.opened).toEqual([hotel(1).pageUrl]);
    expect(outcome).toMatchObject({ outcome: 'done', verdict: 'good', opened: 1 });
    expect(run.recorded).toHaveLength(1);
    expect(run.state.swept).toBe(1);
  });

  it('goes on after a hotel that did not open, or failed to be taken in', async () => {
    const run = setUp({
      pages: pagesOf(new Error('page.goto: Timeout 60000ms exceeded'), DUBAI, BELEK, PHU_QUOC),
      ingestFails: ['hotel-2'],
    });

    const outcome = await run.night.run();

    expect(run.opened).toHaveLength(4);
    // Three pauses between the four hotels, the failed ones included.
    expect(run.slept).toEqual([
      BOOKING_NIGHT_PAUSE_MS,
      BOOKING_NIGHT_PAUSE_MS,
      BOOKING_NIGHT_PAUSE_MS,
    ]);
    expect(run.failed).toEqual([{ hotelId: 'hotel-1', outcome: 'failed' }]);
    expect(run.taken.map((one) => one.hotelId)).toEqual(['hotel-3', 'hotel-4']);
    expect(outcome).toMatchObject({ verdict: 'good', opened: 4, ok: 2, failed: 2 });
    expect(run.lines).toContain('booking page did not open');
    expect(run.lines).toContain('booking page not taken in');
  });

  it('raises an alert when the browser does not answer two nights in a row, closed by a night it does', async () => {
    const first = setUp({ pages: pagesOf(DUBAI), connect: 'fails' });
    expect(await first.night.run()).toMatchObject({ verdict: 'no_browser', opened: 0 });
    expect(first.alerts.has('booking_browser_down')).toBe(false);
    expect(first.state.swept).toBe(1);

    const second = setUp({ pages: pagesOf(DUBAI), connect: 'fails', nights: first.nights });
    expect(await second.night.run()).toMatchObject({ verdict: 'no_browser' });
    expect(second.alerts.get('booking_browser_down')).toEqual({ code: null, value: 2 });
    // A night without a browser is neither bad nor good.
    expect(badNightsInRow(second.nights as BookingPhotoNightRow[])).toBe(0);
    expect(browserDownInRow(second.nights as BookingPhotoNightRow[])).toBe(2);

    const third = setUp({ pages: pagesOf(DUBAI), nights: second.nights });
    third.alerts.set('booking_browser_down', { code: null, value: 2 });
    expect(await third.night.run()).toMatchObject({ verdict: 'good' });
    expect(third.alerts.has('booking_browser_down')).toBe(false);
  });

  it('stops when the browser goes away, without recording the hotels left', async () => {
    const run = setUp({ pages: pagesOf(DUBAI, new BookingBrowserGoneError(), BELEK) });

    expect(await run.night.run()).toMatchObject({ verdict: 'good', stopped: 'browser', opened: 1 });
    expect(run.failed).toEqual([]);
    expect(run.opened).toHaveLength(2);
  });

  it('ends at its time: the hotel it is in is not recorded', async () => {
    const run = setUp({
      pages: pagesOf(DUBAI, BELEK, PHU_QUOC),
      limitMs: 50,
      sleep: (_ms, signal) => sleepFor(10_000, signal),
    });

    expect(await run.night.run()).toMatchObject({ stopped: 'time', opened: 1, ok: 1 });
    expect(run.opened).toEqual([hotel(1).pageUrl]);
    expect(run.recorded).toHaveLength(1);
    expect(run.state.swept).toBe(1);
  });

  it('stops with the job', async () => {
    const job = new AbortController();
    const run = setUp({
      pages: pagesOf(DUBAI, BELEK),
      sleep: () =>
        at(() => {
          job.abort(new Error('expired'));
          throw new Error('expired');
        }),
    });

    expect(await run.night.run(job.signal)).toMatchObject({ stopped: 'time', opened: 1 });
  });

  it('writes a night with nothing to read as idle, and opens no browser for it', async () => {
    const run = setUp({ pages: {}, due: [] });

    expect(await run.night.run()).toMatchObject({ verdict: 'idle', queued: 0 });
    expect(run.state.closed).toBe(0);
    expect(run.state.swept).toBe(1);
    expect(run.recorded).toHaveLength(1);
  });

  it('does nothing but one line without a browser configured', async () => {
    const run = setUp({ pages: pagesOf(DUBAI), connect: 'none' });

    expect(await run.night.run()).toEqual({ outcome: 'no_browser_configured' });
    expect(run.opened).toEqual([]);
    expect(run.recorded).toEqual([]);
    expect(run.state.swept).toBe(0);
    expect(run.lines).toHaveLength(1);
  });

  it('opens nothing while «Запросы к Booking.com» is off: one line, the folder watched (stage 10, part 108)', async () => {
    const run = setUp({
      pages: pagesOf(DUBAI),
      requests: false,
      folder: { usedBytes: 1000, limitBytes: 1000, alert: true },
    });

    expect(await run.night.run()).toEqual({ outcome: 'requests_off' });
    expect(run.opened).toEqual([]);
    expect(run.recorded).toEqual([]);
    expect(run.state.swept).toBe(0);
    expect(run.lines).toEqual(['booking.photos skipped: booking requests are off']);
    expect(run.alerts.get('hotel_photos_folder')).toEqual({ code: 'full', value: 100 });
  });

  it('raises the alert of the folder at its share, full at its limit, and closes it below', async () => {
    const filling = setUp({
      pages: pagesOf(DUBAI),
      folder: { usedBytes: 850, limitBytes: 1000, alert: true },
    });
    await filling.night.run();
    expect(filling.alerts.get('hotel_photos_folder')).toEqual({ code: 'filling', value: 85 });
    expect(filling.recorded[0]).toMatchObject({ usedBytes: 850, limitBytes: 1000 });

    const full = setUp({
      pages: pagesOf(DUBAI),
      on: false,
      folder: { usedBytes: 1000, limitBytes: 1000, alert: true },
    });
    await full.night.run();
    expect(full.alerts.get('hotel_photos_folder')).toEqual({ code: 'full', value: 100 });

    const below = setUp({ pages: pagesOf(DUBAI) });
    below.alerts.set('hotel_photos_folder', { code: 'filling', value: 85 });
    await below.night.run();
    expect(below.alerts.has('hotel_photos_folder')).toBe(false);
  });
});
