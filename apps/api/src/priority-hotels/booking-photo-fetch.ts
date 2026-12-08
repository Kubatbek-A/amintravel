import type { FetchPhoto } from './booking-photos-ingest.js';

/** A photo of Booking.com is fetched within this time, of this size at most (task 12, item 8). */
export const BOOKING_PHOTO_FETCH_MS = 30_000;
export const BOOKING_PHOTO_FETCH_MAX_BYTES = 2 * 1024 * 1024;

/** Why a photo was not fetched: the address, the answer, its type, its size. */
export class BookingPhotoFetchError extends Error {
  override readonly name = 'BookingPhotoFetchError';
  constructor(readonly reason: 'address' | 'status' | 'not_jpeg' | 'too_large') {
    super(`booking photo not fetched: ${reason}`);
  }
}

/** Only Booking's own storage of the photos of hotels, over HTTPS. */
export function isBookingPhotoAddress(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.hostname === 'cf.bstatic.com' &&
      url.port === '' &&
      url.username === '' &&
      url.password === '' &&
      url.pathname.startsWith('/xdata/images/hotel/')
    );
  } catch {
    return false;
  }
}

/**
 * The fetch of the photos of the night (stage 10, part 70): a plain request of the worker, not of
 * the browser, no headers of its own; only `https://cf.bstatic.com/xdata/images/hotel/…`, no
 * redirect followed; an answer 200 of `image/jpeg`, read as it comes and dropped past
 * BOOKING_PHOTO_FETCH_MAX_BYTES; BOOKING_PHOTO_FETCH_MS a photo, and the night's `signal`.
 */
export function bookingPhotoFetcher(
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch,
  options: { timeoutMs?: number; maxBytes?: number } = {},
): FetchPhoto {
  const maxBytes = options.maxBytes ?? BOOKING_PHOTO_FETCH_MAX_BYTES;
  return async (url) => {
    if (!isBookingPhotoAddress(url)) throw new BookingPhotoFetchError('address');
    const response = await fetchImpl(url, {
      redirect: 'error',
      signal: AbortSignal.any([
        signal,
        AbortSignal.timeout(options.timeoutMs ?? BOOKING_PHOTO_FETCH_MS),
      ]),
    });
    const body = response.body;
    const drop = async (reason: BookingPhotoFetchError['reason']): Promise<never> => {
      await body?.cancel().catch(() => undefined);
      throw new BookingPhotoFetchError(reason);
    };
    if (response.status !== 200) return drop('status');
    const type = (response.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
    if (type !== 'image/jpeg') return drop('not_jpeg');
    const length = Number(response.headers.get('content-length') ?? Number.NaN);
    if (Number.isFinite(length) && length > maxBytes) return drop('too_large');
    if (body === null) return new Uint8Array(0);
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader: ReadableStreamDefaultReader<Uint8Array> = body.getReader();
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      const value = chunk.value;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new BookingPhotoFetchError('too_large');
      }
      chunks.push(value);
    }
    return new Uint8Array(Buffer.concat(chunks));
  };
}
