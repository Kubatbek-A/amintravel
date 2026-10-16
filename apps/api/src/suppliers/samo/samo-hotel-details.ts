import { cutText, HOTEL_TEXT_SOURCE_MAX, hotelLine, hotelText } from '../hotel-text.js';
import { SupplierError } from '../supplier-error.js';
import type {
  SupplierHotelAmenity,
  SupplierHotelDetails,
  SupplierHotelPhoto,
} from '../travel-supplier.js';

/*
 * `Hotels_DETAILS` of SAMO (reference, section 4; stage 5, parts 6 and 6b): the description of one
 * hotel. Its JSON form is not documented (the documentation shows XML, `<photos><photo>`), so the
 * answer is read leniently — a hotel or a list of one, the lists as arrays or in the wrappers of
 * the XML form — and only what is shown is kept: the texts and the address as plain text, the
 * features (`attributes`) as short lines, the photos as `https://` links. What the suppliers give
 * (the probe, 2026-10-16): Kompas — an empty string for every hotel; Crystal Bay — an empty string,
 * or a hotel with empty texts and no photos but with its address and features (marks of type 5).
 */

/** The longest text of a hotel kept: the description, the location, the transfer, each. */
export const HOTEL_TEXT_MAX = 3_000;
/** Photos of a hotel kept, at most. */
export const HOTEL_PHOTOS_MAX = 30;
/** The longest link to a photo kept. */
export const HOTEL_PHOTO_URL_MAX = 500;
/** The longest note of a photo kept. */
export const HOTEL_PHOTO_NOTE_MAX = 200;
/** The longest address of a hotel kept, on one line. */
export const HOTEL_ADDRESS_MAX = 300;
/** Features of a hotel kept, at most (Crystal Bay listed 15 for one hotel). */
export const HOTEL_AMENITIES_MAX = 60;
/** The longest group or name of a feature kept. */
export const HOTEL_AMENITY_NAME_MAX = 100;
/**
 * The longest value of a feature kept (`35` of «до аэропорта (км)»): a longer one leaves the whole
 * feature out — cut, it could say something else, and a long text is not a feature.
 */
export const HOTEL_AMENITY_VALUE_MAX = 40;
/** The longest name of a hotel kept (it is only compared, by the probe). */
const HOTEL_NAME_MAX = 200;
/** The SAMO type of a feature that is a mark: the value "1" — the hotel has it; anything else — not. */
const MARK_TYPE = 5;

const ACTION = 'Hotels_DETAILS';

/** The texts of a hotel that are kept, by the field of the answer. */
const TEXT_FIELDS = ['description', 'location', 'transfer'] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * An answer that says the supplier has nothing of the hotel: an empty list, or an empty string —
 * what Kompas and Crystal Bay give for a hotel without a description (2026-10-16).
 */
const saysNothing = (value: unknown): boolean =>
  (Array.isArray(value) && value.length === 0) ||
  (typeof value === 'string' && value.trim() === '');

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
 * What a feature says beyond its name: '' — the hotel has it (a mark of type 5 with "1", or
 * `true`); a number or a short text of another type, as it is; undefined — the hotel has it not, or
 * the value is not one to show (empty, longer than HOTEL_AMENITY_VALUE_MAX, a list, an object).
 */
function amenityValue(type: unknown, value: unknown): string | undefined {
  if (type === MARK_TYPE || type === String(MARK_TYPE)) {
    const has =
      value === 1 || value === true || (typeof value === 'string' && value.trim() === '1');
    return has ? '' : undefined;
  }
  if (value === true) return '';
  const text =
    typeof value === 'number'
      ? Number.isFinite(value)
        ? String(value)
        : undefined
      : hotelLine(value, HOTEL_TEXT_SOURCE_MAX);
  return text === undefined || [...text].length > HOTEL_AMENITY_VALUE_MAX ? undefined : text;
}

/**
 * A feature of the hotel (`attributes`: `{group, name, type, value}`) as a manager and the AI may
 * see it; undefined for one the hotel has not, one without a name, one whose value is not shown, or
 * one with our credentials anywhere in it (looked for in the whole texts, before they are cut).
 */
function amenityOf(
  item: unknown,
  revealsCredentials: (text: string) => boolean,
): SupplierHotelAmenity | undefined {
  if (!isRecord(item)) return undefined;
  const value = amenityValue(item['type'], item['value']);
  if (value === undefined) return undefined;
  const name = hotelLine(item['name'], HOTEL_TEXT_SOURCE_MAX);
  if (name === undefined) return undefined;
  const group = hotelLine(item['group'], HOTEL_TEXT_SOURCE_MAX);
  const texts = [name, group, value].filter(
    (text): text is string => text !== undefined && text !== '',
  );
  if (texts.some((text) => revealsCredentials(text))) return undefined;
  const amenity: SupplierHotelAmenity = { name: cutText(name, HOTEL_AMENITY_NAME_MAX) };
  if (group !== undefined) amenity.group = cutText(group, HOTEL_AMENITY_NAME_MAX);
  if (value !== '') amenity.value = value;
  return amenity;
}

/**
 * The details of a hotel from the value under `Hotels_DETAILS`: undefined for an empty list or an
 * empty string (no hotel, nothing said of it); a value that is not a hotel fails with `unknown`. A
 * text, a feature or a link in which `revealsCredentials` sees our credentials is never kept.
 */
export function readHotelDetails(
  answer: unknown,
  revealsCredentials: (text: string) => boolean,
): SupplierHotelDetails | undefined {
  if (saysNothing(answer)) return undefined;
  const hotel: unknown = Array.isArray(answer) ? answer[0] : answer;
  if (saysNothing(hotel)) return undefined;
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
  const amenities: SupplierHotelAmenity[] = [];
  const named = new Set<string>();
  for (const item of itemsOf(hotel['attributes'], 'attribute')) {
    if (amenities.length === HOTEL_AMENITIES_MAX) break;
    const amenity = amenityOf(item, revealsCredentials);
    if (amenity === undefined) continue;
    const key = `${amenity.group ?? ''}\n${amenity.name}`.toLowerCase();
    if (named.has(key)) continue;
    named.add(key);
    amenities.push(amenity);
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
  const address = kept(hotel['address'], HOTEL_ADDRESS_MAX, true);
  if (address !== undefined) details.address = address;
  if (amenities.length > 0) details.amenities = amenities;
  return details;
}
