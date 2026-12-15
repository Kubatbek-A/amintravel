import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import { describeError } from '../conversations/data-error.js';
import type { BookingNightStop, BookingNightVerdict } from '../db/schema.js';
import { type BookingPage, readBookingPage } from '../hotels/booking-page.js';
import type { BookingPhotoKind } from '../hotels/booking-photo-kinds.js';
import { bookingOn } from '../hotels/booking-requests.js';
import { SettingsService } from '../settings/settings.service.js';
import { SystemAlertsStore } from '../system/system-alerts-store.js';
import {
  BOOKING_BROWSER_CONNECT,
  type BookingBrowser,
  type BookingBrowserConnect,
  BookingBrowserGoneError,
} from './booking-browser.js';
import { bookingPhotoFetcher } from './booking-photo-fetch.js';
import { BookingPhotoHotels } from './booking-photo-hotels.js';
import {
  badNightsInRow,
  BookingPhotoNights,
  type BookingNightRecord,
  browserDownInRow,
} from './booking-photo-nights.js';
import {
  BookingPhotosIngest,
  type BookingPhotosResult,
  type FetchPhoto,
  type HotelPhotoFolder,
} from './booking-photos-ingest.js';

/** At least this long between two hotels (task 12, item 8). */
export const BOOKING_NIGHT_PAUSE_MS = 30_000;
/** A night reads this long at most: the hotel it is in is left unrecorded. */
export const BOOKING_NIGHT_LIMIT_MS = 7 * 60 * 60_000;
/** Bad nights in a row that switch the reading off (item 9). */
export const BOOKING_BAD_NIGHTS_OFF = 3;
/** Nights in a row without a browser that raise the alert. */
export const BOOKING_BROWSER_DOWN_NIGHTS = 2;
/** Answers of Booking that block (403; 405 — the CAPTCHA of AWS WAF; 429): the night stops as at a check. */
const BOOKING_BLOCK_STATUSES = new Set([403, 405, 429]);

/** What the night is given besides its services: its pause, its time, the fetch of a photo. */
export interface BookingNightOptions {
  /** Waits `ms`, or throws when `signal` aborts first. Tests make it instant. */
  sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  pauseMs: number;
  limitMs: number;
  /** The fetch of the photos for the night's `signal`. */
  fetchPhoto: (signal: AbortSignal) => FetchPhoto;
  now: () => Date;
}
export const BOOKING_NIGHT_OPTIONS = Symbol('BOOKING_NIGHT_OPTIONS');

/** Waits `ms`, or less when `signal` aborts (then throws its reason). */
export function sleepFor(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason as Error);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason as Error);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export const DEFAULT_BOOKING_NIGHT_OPTIONS: BookingNightOptions = {
  sleep: sleepFor,
  pauseMs: BOOKING_NIGHT_PAUSE_MS,
  limitMs: BOOKING_NIGHT_LIMIT_MS,
  fetchPhoto: (signal) => bookingPhotoFetcher(signal),
  now: () => new Date(),
};

/** What one run of the job came to (its output: numbers only). */
export type BookingNightOutcome =
  | { outcome: 'no_browser_configured' }
  | { outcome: 'off' }
  // Stage 10, part 108: «Запросы к Booking.com» off.
  | { outcome: 'requests_off' }
  | {
      outcome: 'done';
      verdict: BookingNightVerdict;
      stopped: BookingNightStop | null;
      switchedOff: boolean;
      queued: number;
      opened: number;
      ok: number;
      failed: number;
      unknown: number;
      checks: number;
    };

/** Where the night writes its lines (ids, codes and numbers only). PinoLogger fits it. */
export interface NightLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
  error(fields: Record<string, unknown>, message: string): void;
}

/** The percent of the folder taken, whole. */
const percentOf = (folder: HotelPhotoFolder) =>
  folder.limitBytes <= 0 ? 100 : Math.floor((folder.usedBytes * 100) / folder.limitBytes);

/**
 * The night of the photos of Booking.com (stage 10, part 70; task 12, items 8, 9, 17, 18, 28) — the
 * job `booking.photos`, once a night. Without a browser configured (BOOKING_BROWSER_WS) one line and
 * nothing more; with the reading off (`hotels.bookingPhotos`) only the folder is looked at. Else the
 * hotels due (BookingPhotoHotels.due), one at a time, BOOKING_NIGHT_PAUSE_MS between two: the page in
 * the browser, read (readBookingPage) and taken in (BookingPhotosIngest.ingest); a page that did not
 * open is recorded `failed`. A check «не робот» stops the night at once: no other hotel is opened.
 * BOOKING_NIGHT_LIMIT_MS at most: the hotel it is in then is not recorded. A night is bad when a check
 * came or more than half of the pages opened gave nothing (did not open, or no page of a hotel);
 * BOOKING_BAD_NIGHTS_OFF bad nights in a row switch the reading off and raise the alert
 * `booking_reading_off`, which the first night after an administrator switched it on closes. A browser
 * that does not answer BOOKING_BROWSER_DOWN_NIGHTS nights in a row raises `booking_browser_down`; the
 * folder filled to `hotels.bookingPhotoAlertPercent` — `hotel_photos_folder`. Then the photos of the
 * hotels no more wanted go (BookingPhotosIngest.sweep), and the night is written with its numbers.
 */
@Injectable()
export class BookingNight {
  constructor(
    @Inject(BOOKING_BROWSER_CONNECT) private readonly connect: BookingBrowserConnect | null,
    @Inject(BookingPhotoHotels) private readonly hotels: Pick<BookingPhotoHotels, 'due'>,
    @Inject(BookingPhotosIngest)
    private readonly ingest: Pick<BookingPhotosIngest, 'ingest' | 'failed' | 'sweep' | 'folder'>,
    @Inject(BookingPhotoNights)
    private readonly nights: Pick<BookingPhotoNights, 'recent' | 'record' | 'switchOff'>,
    @Inject(SystemAlertsStore)
    private readonly alerts: Pick<SystemAlertsStore, 'open' | 'seen' | 'resolve'>,
    @Inject(SettingsService)
    private readonly settings: Pick<SettingsService, 'current' | 'invalidate'>,
    @Inject(BOOKING_NIGHT_OPTIONS) private readonly options: BookingNightOptions,
    @InjectPinoLogger(BookingNight.name) private readonly logger: NightLogger,
  ) {}

  async run(signal?: AbortSignal): Promise<BookingNightOutcome> {
    // Stage 10, part 108: no request to Booking.com at all — no browser, no photo; the folder of
    // the photos kept is watched all the same.
    if (!(await this.settings.current('hotels.bookingRequests'))) {
      await this.#watchFolder(this.options.now());
      this.logger.info({}, 'booking.photos skipped: booking requests are off');
      return { outcome: 'requests_off' };
    }
    if (this.connect === null) {
      this.logger.info(
        {},
        'booking night: no browser configured (BOOKING_BROWSER_WS), nothing read',
      );
      return { outcome: 'no_browser_configured' };
    }
    const startedAt = this.options.now();
    if (!(await this.settings.current('hotels.bookingPhotos'))) {
      await this.#watchFolder(startedAt);
      this.logger.info({}, 'booking night: the reading is off');
      return { outcome: 'off' };
    }
    // On: an administrator switched it on again after the night switched it off.
    await this.alerts.resolve('booking_reading_off', startedAt);

    const night: BookingNightRecord = {
      startedAt,
      finishedAt: startedAt,
      verdict: 'idle',
      stopped: null,
      switchedOff: false,
      queued: 0,
      opened: 0,
      ok: 0,
      failed: 0,
      unknown: 0,
      checks: 0,
      rooms: 0,
      roomPhotos: 0,
      kinds: {},
      fetched: 0,
      asked: 0,
      usedBytes: 0,
      limitBytes: 0,
    };
    const due = await this.hotels.due(startedAt);
    night.queued = due.length;
    if (due.length > 0) {
      const limit = AbortSignal.timeout(this.options.limitMs);
      const nightSignal = signal === undefined ? limit : AbortSignal.any([signal, limit]);
      let browser: BookingBrowser | undefined;
      try {
        browser = await this.connect(nightSignal);
      } catch (error) {
        night.verdict = 'no_browser';
        this.logger.error(
          { err: describeError(error) },
          'booking night: the browser did not answer',
        );
      }
      if (browser !== undefined) {
        try {
          await this.#read(browser, due, night, nightSignal);
        } finally {
          await browser.close().catch(() => undefined);
        }
        night.verdict = this.#verdictOf(night);
      }
    }
    return this.#finish(night);
  }

  /** The hotels of the night, one at a time, until the last, a check, the time or the browser gone. */
  async #read(
    browser: BookingBrowser,
    due: Awaited<ReturnType<BookingPhotoHotels['due']>>,
    night: BookingNightRecord,
    signal: AbortSignal,
  ): Promise<void> {
    const fetchPhoto = this.options.fetchPhoto(signal);
    for (const [index, hotel] of due.entries()) {
      if (index > 0) {
        try {
          await this.options.sleep(this.options.pauseMs, signal);
        } catch {
          night.stopped = 'time';
          return;
        }
      }
      if (
        index > 0 &&
        !(await bookingOn((key) => this.settings.current(key), 'hotels.bookingPhotos'))
      ) {
        this.logger.info(
          { opened: night.opened },
          'booking night stopped: the reading was switched off',
        );
        return;
      }
      if (signal.aborted) {
        night.stopped = 'time';
        return;
      }
      let page: BookingPage;
      try {
        const opened = await browser.open(hotel.pageUrl, signal);
        const blocked = [opened.status, opened.lastStatus].some(
          (status) => status !== null && BOOKING_BLOCK_STATUSES.has(status),
        );
        page = blocked ? { state: 'check' } : readBookingPage(opened.html);
      } catch (error) {
        if (signal.aborted) {
          night.stopped = 'time';
          return;
        }
        if (error instanceof BookingBrowserGoneError) {
          night.stopped = 'browser';
          this.logger.error({ hotelId: hotel.hotelId }, 'booking night: the browser is gone');
          return;
        }
        night.opened += 1;
        night.failed += 1;
        this.logger.warn(
          { hotelId: hotel.hotelId, hotel: hotel.name, err: describeError(error) },
          'booking page did not open',
        );
        try {
          await this.ingest.failed(hotel.hotelId, hotel.pageUrl, 'failed', this.options.now());
        } catch (recordError) {
          this.logger.error(
            { hotelId: hotel.hotelId, err: describeError(recordError) },
            'booking page not recorded',
          );
        }
        continue;
      }
      let result: BookingPhotosResult;
      try {
        result = await this.ingest.ingest(hotel.hotelId, hotel.pageUrl, page, fetchPhoto, {
          now: this.options.now(),
          signal,
        });
      } catch (error) {
        if (signal.aborted) {
          night.stopped = 'time';
          return;
        }
        // Ours, not the page's (the database, the files): the next night tries the hotel again.
        night.opened += 1;
        night.failed += 1;
        this.logger.error(
          { hotelId: hotel.hotelId, err: describeError(error) },
          'booking page not taken in',
        );
        continue;
      }
      night.opened += 1;
      this.#count(night, result);
      if (result.outcome === 'check') {
        night.stopped = 'check';
        this.logger.warn(
          { hotelId: hotel.hotelId, opened: night.opened, queued: night.queued },
          'booking night stopped: a check «не робот»',
        );
        return;
      }
    }
  }

  #count(night: BookingNightRecord, result: BookingPhotosResult): void {
    switch (result.outcome) {
      case 'ok':
        night.ok += 1;
        break;
      case 'check':
        night.checks += 1;
        break;
      case 'unknown':
        night.unknown += 1;
        break;
      default:
        // No such hotel any more, or no folder of files: not the page's fault, nothing read.
        night.failed += 1;
    }
    night.rooms += result.rooms;
    night.roomPhotos += result.roomPhotos;
    night.fetched += result.fetched;
    night.asked += result.asked;
    for (const [kind, count] of Object.entries(result.kinds) as [BookingPhotoKind, number][]) {
      night.kinds[kind] = (night.kinds[kind] ?? 0) + count;
    }
  }

  /** Bad: a check, or more than half of the pages opened gave nothing; idle: none opened. */
  #verdictOf(night: BookingNightRecord): BookingNightVerdict {
    if (night.checks > 0) return 'bad';
    if (night.opened === 0) return night.stopped === 'browser' ? 'no_browser' : 'idle';
    return (night.failed + night.unknown) * 2 > night.opened ? 'bad' : 'good';
  }

  /** The sweep, the folder, the switch and the alerts; the night written with its numbers. */
  async #finish(night: BookingNightRecord): Promise<BookingNightOutcome> {
    const now = this.options.now();
    try {
      await this.ingest.sweep(now);
    } catch (error) {
      this.logger.error({ err: describeError(error) }, 'booking photos not swept');
    }
    const folder = await this.#watchFolder(now);
    night.usedBytes = folder.usedBytes;
    night.limitBytes = folder.limitBytes;

    const before = await this.nights.recent(30);
    if (night.verdict === 'bad' && badNightsInRow(before) + 1 >= BOOKING_BAD_NIGHTS_OFF) {
      // Off already (an administrator switched it off meanwhile): the count ends here all the same.
      await this.nights.switchOff();
      night.switchedOff = true;
      this.settings.invalidate();
      if (night.switchedOff) {
        await this.alerts.open(
          'booking_reading_off',
          { code: night.checks > 0 ? 'check' : 'empty', value: BOOKING_BAD_NIGHTS_OFF },
          now,
        );
        this.logger.warn(
          { nights: BOOKING_BAD_NIGHTS_OFF },
          'booking reading switched itself off: bad nights in a row',
        );
      }
    }
    if (night.verdict === 'no_browser') {
      const down = browserDownInRow(before) + 1;
      if (down >= BOOKING_BROWSER_DOWN_NIGHTS) {
        const finding = { code: null, value: down };
        if (!(await this.alerts.open('booking_browser_down', finding, now))) {
          await this.alerts.seen('booking_browser_down', finding, now);
        }
      }
    } else if (night.verdict !== 'idle') {
      await this.alerts.resolve('booking_browser_down', now);
    }

    night.finishedAt = this.options.now();
    await this.nights.record(night);
    // One line for the report (item 28): numbers only.
    this.logger.info(
      {
        verdict: night.verdict,
        stopped: night.stopped,
        switchedOff: night.switchedOff,
        queued: night.queued,
        opened: night.opened,
        ok: night.ok,
        failed: night.failed,
        unknown: night.unknown,
        checks: night.checks,
        rooms: night.rooms,
        roomPhotos: night.roomPhotos,
        kinds: night.kinds,
        fetched: night.fetched,
        asked: night.asked,
        usedBytes: night.usedBytes,
        limitBytes: night.limitBytes,
        seconds: Math.round((night.finishedAt.getTime() - night.startedAt.getTime()) / 1000),
      },
      'booking night done',
    );
    return {
      outcome: 'done',
      verdict: night.verdict,
      stopped: night.stopped,
      switchedOff: night.switchedOff,
      queued: night.queued,
      opened: night.opened,
      ok: night.ok,
      failed: night.failed,
      unknown: night.unknown,
      checks: night.checks,
    };
  }

  /** The alert of the folder of the photos: opened, seen again or closed (item 17). */
  async #watchFolder(now: Date): Promise<HotelPhotoFolder> {
    const folder = await this.ingest.folder();
    if (folder.alert) {
      const finding = {
        code: folder.usedBytes >= folder.limitBytes ? 'full' : 'filling',
        value: percentOf(folder),
      };
      if (!(await this.alerts.open('hotel_photos_folder', finding, now))) {
        await this.alerts.seen('hotel_photos_folder', finding, now);
      }
    } else {
      await this.alerts.resolve('hotel_photos_folder', now);
    }
    return folder;
  }
}
