import { describe, expect, it } from 'vitest';
import {
  BOOKING_PHOTO_FETCH_MAX_BYTES,
  BookingPhotoFetchError,
  bookingPhotoFetcher,
  isBookingPhotoAddress,
} from './booking-photo-fetch.js';
import { isBookingHotelAddress, isBookingRussianPage } from './booking-browser.js';

const PHOTO = 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/123.jpg?k=abc';

/** A fetch that answers `body` with these headers, and keeps what it was asked. */
function fakeFetch(
  body: Uint8Array | ReadableStream<Uint8Array> | null,
  init: { status?: number; type?: string | null; length?: number } = {},
) {
  const asked: { url: string; init: RequestInit | undefined }[] = [];
  const fetchImpl = ((url: string, request?: RequestInit) => {
    asked.push({ url, init: request });
    const headers = new Headers();
    if (init.type !== null) headers.set('content-type', init.type ?? 'image/jpeg');
    if (init.length !== undefined) headers.set('content-length', String(init.length));
    return Promise.resolve(
      new Response(body as ConstructorParameters<typeof Response>[0], {
        status: init.status ?? 200,
        headers,
      }),
    );
  }) as typeof fetch;
  return { fetchImpl, asked };
}

const reason = async (work: Promise<unknown>) => {
  try {
    await work;
  } catch (error) {
    return error instanceof BookingPhotoFetchError ? error.reason : String(error);
  }
  return 'fetched';
};

/** The fetch of the photos of the night (stage 10, part 70): only Booking's JPEG, not too large. */
describe('the fetch of a photo of Booking.com', () => {
  it('takes a JPEG of cf.bstatic.com, with no header of its own and no redirect followed', async () => {
    const { fetchImpl, asked } = fakeFetch(new Uint8Array([0xff, 0xd8, 1, 2]), {
      type: 'image/jpeg; charset=binary',
    });
    const bytes = await bookingPhotoFetcher(new AbortController().signal, fetchImpl)(PHOTO);

    expect([...bytes]).toEqual([0xff, 0xd8, 1, 2]);
    expect(asked).toHaveLength(1);
    expect(asked[0]!.url).toBe(PHOTO);
    expect(asked[0]!.init?.redirect).toBe('error');
    expect(asked[0]!.init?.headers).toBeUndefined();
    expect(asked[0]!.init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('never asks another address', async () => {
    for (const url of [
      'http://cf.bstatic.com/xdata/images/hotel/max1024x768/1.jpg',
      'https://cf.bstatic.com.evil.example/xdata/images/hotel/1.jpg',
      'https://cf.bstatic.com/images/other/1.jpg',
      'https://cf.bstatic.com:8443/xdata/images/hotel/1.jpg',
      'https://user@cf.bstatic.com/xdata/images/hotel/1.jpg',
      'https://www.booking.com/hotel/ae/x.ru.html',
      'not a url',
    ]) {
      const { fetchImpl, asked } = fakeFetch(new Uint8Array([1]));
      expect(await reason(bookingPhotoFetcher(new AbortController().signal, fetchImpl)(url))).toBe(
        'address',
      );
      expect(asked).toEqual([]);
    }
    expect(isBookingPhotoAddress(PHOTO)).toBe(true);
  });

  it('drops what is no JPEG, an answer other than 200, and a file too large', async () => {
    const signal = new AbortController().signal;
    expect(
      await reason(
        bookingPhotoFetcher(
          signal,
          fakeFetch(new Uint8Array([1]), { type: 'image/webp' }).fetchImpl,
        )(PHOTO),
      ),
    ).toBe('not_jpeg');
    expect(
      await reason(
        bookingPhotoFetcher(
          signal,
          fakeFetch(new Uint8Array([1]), { type: null }).fetchImpl,
        )(PHOTO),
      ),
    ).toBe('not_jpeg');
    expect(
      await reason(
        bookingPhotoFetcher(
          signal,
          fakeFetch(new Uint8Array([1]), { status: 404 }).fetchImpl,
        )(PHOTO),
      ),
    ).toBe('status');
    // Said too large before it comes.
    expect(
      await reason(
        bookingPhotoFetcher(
          signal,
          fakeFetch(new Uint8Array([1]), { length: BOOKING_PHOTO_FETCH_MAX_BYTES + 1 }).fetchImpl,
        )(PHOTO),
      ),
    ).toBe('too_large');
    // Not said: the reading stops once it is past the limit, the rest is never read.
    let pulled = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new Uint8Array(1024));
      },
    });
    expect(
      await reason(
        bookingPhotoFetcher(signal, fakeFetch(endless).fetchImpl, { maxBytes: 10 * 1024 })(PHOTO),
      ),
    ).toBe('too_large');
    expect(pulled).toBeLessThan(20);
  });

  it('stops with the night', async () => {
    const night = new AbortController();
    night.abort(new Error('the night is over'));
    const fetchImpl = ((_url: string, request?: RequestInit) =>
      Promise.resolve().then(() => {
        request?.signal?.throwIfAborted();
        return new Response(new Uint8Array([1]), { headers: { 'content-type': 'image/jpeg' } });
      })) as typeof fetch;
    expect(await reason(bookingPhotoFetcher(night.signal, fetchImpl)(PHOTO))).toBe(
      'Error: the night is over',
    );
  });
});

/** Which pages the browser opens, and where a page may end up (stage 10, part 70). */
describe('the addresses of the browser of the night', () => {
  it('opens only the Russian page of a hotel at Booking.com', () => {
    expect(isBookingRussianPage('https://www.booking.com/hotel/ae/stella-di-mare.ru.html')).toBe(
      true,
    );
    for (const url of [
      'https://www.booking.com/hotel/ae/stella-di-mare.html',
      'https://www.booking.com/hotel/ae/stella-di-mare.ru.html?checkin=2027-01-01',
      'http://www.booking.com/hotel/ae/stella-di-mare.ru.html',
      'https://booking.com.evil.example/hotel/ae/x.ru.html',
      'https://www.booking.com/searchresults.ru.html',
      'http://127.0.0.1:8080/hotel/ae/x.ru.html',
    ]) {
      expect(isBookingRussianPage(url)).toBe(false);
    }
  });

  it('takes a page that ended up at a page of a hotel at Booking.com only', () => {
    expect(isBookingHotelAddress('https://www.booking.com/hotel/ae/x.ru.html?aid=1')).toBe(true);
    for (const url of [
      'https://www.booking.com/',
      'https://www.booking.com/searchresults.ru.html',
      'https://account.booking.com/sign-in',
      'http://www.booking.com/hotel/ae/x.ru.html',
      'about:blank',
    ]) {
      expect(isBookingHotelAddress(url)).toBe(false);
    }
  });
});
