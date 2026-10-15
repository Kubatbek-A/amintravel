import { cutText, HOTEL_TEXT_SOURCE_MAX, hotelLine, hotelText } from '../hotel-text.js';
import { SupplierError } from '../supplier-error.js';
import type { SupplierHotelDetails, SupplierHotelPhoto } from '../travel-supplier.js';

/*
 * `Hotels_DETAILS` of SAMO (reference, section 4; stage 5, part 6): the description of one hotel.
 * Its JSON form is not documented (the documentation shows XML, `<photos><photo>`), and no live
 * answer has been seen yet (the probe, `supplier-probe --details`, shows it): so the answer is read
 * leniently — a hotel or a list of one, the photos as a list or in the wrappers of the XML form —
 * and only what is shown is kept: the texts as plain text, the photos as `https://` links.
 */

/** The longest text of a hotel kept: the description, the location, the transfer, each. */
export const HOTEL_TEXT_MAX = 3_000;
/** Photos of a hotel kept, at most. */
export const HOTEL_PHOTOS_MAX = 30;
/** The longest link to a photo kept. */
export const HOTEL_PHOTO_URL_MAX = 500;
/** The longest note of a photo kept. */
export const HOTEL_PHOTO_NOTE_MAX = 200;
/** The longest name of a hotel kept (it is only compared, by the probe). */
const HOTEL_NAME_MAX = 200;

const ACTION = 'Hotels_DETAILS';

/** The texts of a hotel that are kept, by the field of the answer. */
const TEXT_FIELDS = ['description', 'location', 'transfer'] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The items of a list as SAMO may send one in JSON: a plain array, or the wrapper of the XML form
 * kept as an object (`{photo: [...]}`, or `{photo: {...}}` for a single one); anything else is none.
 */
function itemsOf(value: unknown, item: string): unknown[] {
  if (Array.isArray(value)) return value;
  if (!isRecord(value)) return [];
  const inner = value[item];
  if (Array.isArray(inner)) return inner;
  return isRecord(inner) ? [inner] : [];
}

/** A SAMO id, a number or a string of digits, as text; undefined for anything else. */
function samoId(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return String(value);
  return typeof value === 'string' && /^\d+$/.test(value) ? value : undefined;
}

/**
 * A link to a photo that may be shown to a manager: `https://` (neither a script nor a page of the
 * operator's own network), a URL without a user or a password in it, not longer than
 * HOTEL_PHOTO_URL_MAX, nothing of our credentials in it — in the form the browser opens.
 */
function photoUrl(
  value: unknown,
  revealsCredentials: (text: string) => boolean,
): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (text.length > HOTEL_PHOTO_URL_MAX || !text.toLowerCase().startsWith('https://')) {
    return undefined;
  }
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') return undefined;
  if (url.href.length > HOTEL_PHOTO_URL_MAX) return undefined;
  if (revealsCredentials(text) || revealsCredentials(url.href)) return undefined;
  return url.href;
}

/**
 * The details of a hotel from the value under `Hotels_DETAILS`: undefined for an empty list (no
 * hotel); a value that is not a hotel fails with `unknown`. A text or a link in which
 * `revealsCredentials` sees our credentials is never kept.
 */
export function readHotelDetails(
  answer: unknown,
  revealsCredentials: (text: string) => boolean,
): SupplierHotelDetails | undefined {
  if (Array.isArray(answer) && answer.length === 0) return undefined;
  const hotel: unknown = Array.isArray(answer) ? answer[0] : answer;
  if (!isRecord(hotel)) {
    throw new SupplierError({
      code: 'unknown',
      action: ACTION,
      detail: `unexpected answer at ${ACTION}: not a hotel`,
    });
  }
  const photos: SupplierHotelPhoto[] = [];
  const seen = new Set<string>();
  /** A text of the answer, checked whole for the credentials and only then cut to `max`. */
  const kept = (value: unknown, max: number, line: boolean): string | undefined => {
    const whole = (line ? hotelLine : hotelText)(value, HOTEL_TEXT_SOURCE_MAX);
    return whole === undefined || revealsCredentials(whole) ? undefined : cutText(whole, max);
  };
  let skippedPhotos = 0;
  for (const item of itemsOf(hotel['photos'], 'photo')) {
    if (photos.length === HOTEL_PHOTOS_MAX) break;
    const url = photoUrl(isRecord(item) ? item['url'] : item, revealsCredentials);
    if (url === undefined) {
      skippedPhotos += 1;
      continue;
    }
    if (seen.has(url)) continue;
    seen.add(url);
    const note = isRecord(item) ? kept(item['note'], HOTEL_PHOTO_NOTE_MAX, true) : undefined;
    photos.push(note === undefined ? { url } : { url, note });
  }
  const details: SupplierHotelDetails = { photos, skippedPhotos };
  const id = samoId(hotel['id']);
  if (id !== undefined) details.externalId = id;
  const name = kept(hotel['name'], HOTEL_NAME_MAX, true);
  if (name !== undefined) details.name = name;
  for (const field of TEXT_FIELDS) {
    const text = kept(hotel[field], HOTEL_TEXT_MAX, false);
    if (text !== undefined) details[field] = text;
  }
  return details;
}
