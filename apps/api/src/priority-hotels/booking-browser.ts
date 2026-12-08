import type { Browser, BrowserContext } from 'playwright-core';
import { bookingRussianPage } from '../hotels/booking-url.js';

/** A page of a hotel opened by the browser: its HTML, where it ended up, the status of the first answer. */
export interface OpenedBookingPage {
  html: string;
  /** The address after the redirects. */
  finalUrl: string;
  /** The status of the first answer (202: the page of Booking that checks the browser); null — none. */
  status: number | null;
  /** The status of the last answer of the page itself (after the check went on by itself); null — none. */
  lastStatus: number | null;
}

/**
 * The browser of the night of the photos of Booking.com (stage 10, part 70; task 12, item 8): one
 * page at a time, a tab of its own each, closed after. `open` throws BookingBrowserGoneError once the
 * browser is gone (the night stops: no hotel after it is tried), any other error for the page alone.
 */
export interface BookingBrowser {
  open(url: string, signal: AbortSignal): Promise<OpenedBookingPage>;
  close(): Promise<void>;
}

/** Connects to the browser for one night; throws when it does not answer. */
export type BookingBrowserConnect = (signal: AbortSignal) => Promise<BookingBrowser>;

/** The connection of the worker to the browser; null — none configured (BOOKING_BROWSER_WS unset). */
export const BOOKING_BROWSER_CONNECT = Symbol('BOOKING_BROWSER_CONNECT');

/** The browser went away during the night (its container stopped or was killed for its memory). */
export class BookingBrowserGoneError extends Error {
  override readonly name = 'BookingBrowserGoneError';
  constructor() {
    super('the browser is gone');
  }
}

/** The address handed to the browser is no Russian page of a hotel at Booking.com. */
export class BookingAddressError extends Error {
  override readonly name = 'BookingAddressError';
  constructor() {
    super('not a Russian page of a hotel at Booking.com');
  }
}

/** Only `https://www.booking.com/hotel/<cc>/<slug>.ru.html`, exactly as BookingPhotoHotels gives it. */
export function isBookingRussianPage(url: string): boolean {
  return bookingRussianPage(url) === url;
}

/** Where a page may end up after its redirects: a page of a hotel at Booking.com, nothing else. */
export function isBookingHotelAddress(url: string): boolean {
  try {
    const address = new URL(url);
    return (
      address.protocol === 'https:' &&
      address.hostname === 'www.booking.com' &&
      address.port === '' &&
      address.pathname.startsWith('/hotel/')
    );
  } catch {
    return false;
  }
}

/** The data of a hotel are in the HTML: the reader has something to read (as the probe waited). */
const HOTEL_DATA = /RoomData:|hprt-table|hp_hotel_name|property-description/u;

/** The time of the first answer of a page, and the time its data may take to come after it. */
export const BOOKING_PAGE_TIMEOUT_MS = 60_000;
export const BOOKING_PAGE_WAIT_MS = 60_000;
const BOOKING_PAGE_POLL_MS = 5_000;
/** The time to connect to the browser (it starts Chromium at the connection). */
export const BOOKING_CONNECT_TIMEOUT_MS = 60_000;

export interface PlaywrightBookingBrowserOptions {
  /**
   * Which addresses may be opened: the Russian pages of hotels at Booking.com. Only a local trial
   * of the browser itself widens it (a page of a server of its own); the night never does.
   */
  allowUrl?: (url: string) => boolean;
  /** Where a page may end up after its redirects; the same rule. */
  allowFinalUrl?: (url: string) => boolean;
  /** How long the data of a page may take to come after its first answer. */
  waitMs?: number;
  pollMs?: number;
}

/** Waits `ms`, or less when `signal` aborts (then throws its reason). */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason as Error);
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason as Error);
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * The browser of Playwright on the server (the service `browser` of compose.yaml: `playwright
 * run-server`), reached by `playwright-core` of the same version. Nothing to get around a check of
 * Booking.com (the owner, 2026-12-07): the context as it comes (no name of another browser, no
 * language, no proxy, no headers of its own, no plugin), no click, no date, no input. A page whose
 * first answer is Booking's page that checks the browser (202) gets the time a browser takes to pass
 * it by itself — the night only waits for the data of the hotel in the HTML, as the probe did.
 */
export class PlaywrightBookingBrowser implements BookingBrowser {
  private constructor(
    private readonly browser: Browser,
    private readonly context: BrowserContext,
    private readonly options: Required<PlaywrightBookingBrowserOptions>,
  ) {}

  /** Connects to the server of Playwright at `wsEndpoint` (`ws://browser:3000/`). */
  static async connect(
    wsEndpoint: string,
    signal: AbortSignal,
    options: PlaywrightBookingBrowserOptions = {},
  ): Promise<PlaywrightBookingBrowser> {
    signal.throwIfAborted();
    const { chromium } = await import('playwright-core');
    const browser = await chromium.connect(wsEndpoint, { timeout: BOOKING_CONNECT_TIMEOUT_MS });
    try {
      signal.throwIfAborted();
      const context = await browser.newContext();
      return new PlaywrightBookingBrowser(browser, context, {
        allowUrl: options.allowUrl ?? isBookingRussianPage,
        allowFinalUrl: options.allowFinalUrl ?? isBookingHotelAddress,
        waitMs: options.waitMs ?? BOOKING_PAGE_WAIT_MS,
        pollMs: options.pollMs ?? BOOKING_PAGE_POLL_MS,
      });
    } catch (error) {
      await browser.close().catch(() => undefined);
      throw error;
    }
  }

  async open(url: string, signal: AbortSignal): Promise<OpenedBookingPage> {
    if (!this.options.allowUrl(url)) throw new BookingAddressError();
    if (!this.browser.isConnected()) throw new BookingBrowserGoneError();
    signal.throwIfAborted();
    const page = await this.context.newPage();
    let lastStatus: number | null = null;
    page.on('response', (response) => {
      if (response.request().isNavigationRequest() && response.frame() === page.mainFrame()) {
        lastStatus = response.status();
      }
    });
    // Stopped (the night's time is up): the page is closed, which ends what it waits for.
    const onAbort = () => void page.close().catch(() => undefined);
    signal.addEventListener('abort', onAbort, { once: true });
    try {
      const first = await page.goto(url, {
        waitUntil: 'domcontentloaded',
        timeout: BOOKING_PAGE_TIMEOUT_MS,
      });
      const status = first?.status() ?? null;
      const until = Date.now() + this.options.waitMs;
      // The page of Booking that checks the browser goes on to the page of the hotel by itself: while
      // it navigates there is no content to take, and the next look takes it.
      const contentNow = () => page.content().catch(() => '');
      let html = await contentNow();
      while (!HOTEL_DATA.test(html) && Date.now() < until) {
        await pause(this.options.pollMs, signal);
        html = await contentNow();
      }
      if (html === '') html = await page.content();
      const finalUrl = page.url();
      if (!this.options.allowFinalUrl(finalUrl)) {
        // Sent somewhere else: nothing of that page is read.
        return { html: '', finalUrl, status, lastStatus };
      }
      return { html, finalUrl, status, lastStatus };
    } catch (error) {
      signal.throwIfAborted();
      if (!this.browser.isConnected()) throw new BookingBrowserGoneError();
      throw error;
    } finally {
      signal.removeEventListener('abort', onAbort);
      await page.close().catch(() => undefined);
    }
  }

  async close(): Promise<void> {
    await this.context.close().catch(() => undefined);
    await this.browser.close().catch(() => undefined);
  }
}

/** The connection of the night to the browser at `wsEndpoint`. */
export function playwrightBookingBrowser(wsEndpoint: string): BookingBrowserConnect {
  return (signal) => PlaywrightBookingBrowser.connect(wsEndpoint, signal);
}
