import { BOOKING_HOTEL_URL_PREFIX } from '@amin/contracts';
import { normalizeName } from '../search/search-plan.js';
import { hotelNameKeys, LOOSE_KEY_MIN, looseKey, strictKey } from './hotel-matching.js';

/*
 * The link of a hotel at Booking.com (stage 6, part 5c; the owner's decision 3): what the web
 * search of OpenAI answers is data, and the code decides — the address must be a page of a hotel
 * (`/hotel/<country>/<name>.html`), its country the hotel's, its name the hotel's. Nothing of
 * Booking.com is read by us. Pure functions.
 */

/** The hosts a link of Booking.com may name. */
const BOOKING_HOSTS = new Set(['www.booking.com', 'booking.com']);
/** `/hotel/vn/the-palmy-phu-quoc-resort-amp-spa.ru.html`: the country, the name, the language (dropped). */
const BOOKING_PATH = /^\/hotel\/([a-z]{2})\/([a-z0-9-]+?)(?:\.[a-z]{2}(?:-[a-z]{2})?)?\.html$/;

/**
 * The ISO 3166-1 codes of the countries the agency sells, by their Russian names as the catalogs
 * of the suppliers write them (compared by `normalizeName`). A country not here gets no link at
 * Booking.com (`country_unknown`): a new direction is added here with its release.
 */
export const COUNTRY_CODES: Readonly<Record<string, string>> = {
  вьетнам: 'vn',
  таиланд: 'th',
  оаэ: 'ae',
  'объединенные арабские эмираты': 'ae',
  турция: 'tr',
  китай: 'cn',
  хайнань: 'cn',
  грузия: 'ge',
  мальдивы: 'mv',
  маврикий: 'mu',
  индия: 'in',
  гоа: 'in',
  египет: 'eg',
  малайзия: 'my',
  азербайджан: 'az',
  катар: 'qa',
  'шри-ланка': 'lk',
  'шри ланка': 'lk',
  индонезия: 'id',
  бали: 'id',
  танзания: 'tz',
  занзибар: 'tz',
  сейшелы: 'sc',
  'сейшельские острова': 'sc',
  оман: 'om',
  'саудовская аравия': 'sa',
  бахрейн: 'bh',
  сингапур: 'sg',
  кипр: 'cy',
  греция: 'gr',
  черногория: 'me',
  албания: 'al',
  хорватия: 'hr',
  болгария: 'bg',
  чехия: 'cz',
  венгрия: 'hu',
  испания: 'es',
  италия: 'it',
  франция: 'fr',
  финляндия: 'fi',
  словения: 'si',
  доминикана: 'do',
  'доминиканская республика': 'do',
  мексика: 'mx',
  кения: 'ke',
  казахстан: 'kz',
  узбекистан: 'uz',
  кыргызстан: 'kg',
  киргизия: 'kg',
  армения: 'am',
  украина: 'ua',
  австрия: 'at',
  аргентина: 'ar',
  япония: 'jp',
  'южная корея': 'kr',
  корея: 'kr',
  иордания: 'jo',
  израиль: 'il',
  марокко: 'ma',
  тунис: 'tn',
  куба: 'cu',
  португалия: 'pt',
  германия: 'de',
  польша: 'pl',
  сербия: 'rs',
  мальта: 'mt',
  россия: 'ru',
  беларусь: 'by',
  // The English names a search may carry (the model searched «China», «Vietnam»: part 5h).
  vietnam: 'vn',
  thailand: 'th',
  china: 'cn',
  turkey: 'tr',
  turkiye: 'tr',
  uae: 'ae',
  'united arab emirates': 'ae',
  egypt: 'eg',
  maldives: 'mv',
  indonesia: 'id',
  malaysia: 'my',
  'sri lanka': 'lk',
  georgia: 'ge',
  mauritius: 'mu',
  seychelles: 'sc',
  azerbaijan: 'az',
  kazakhstan: 'kz',
  uzbekistan: 'uz',
  india: 'in',
  qatar: 'qa',
  oman: 'om',
  tanzania: 'tz',
};

/** The code of a country by its Russian name; undefined for one not sold. */
export function countryCodeOf(country: string): string | undefined {
  return COUNTRY_CODES[normalizeName(country)];
}

/**
 * A link to a page of a hotel at Booking.com in its canonical form (`BOOKING_HOTEL_URL_PREFIX`,
 * no language, no query, no fragment), with the country and the name of the path; undefined for
 * anything else.
 */
export function normalizeBookingUrl(
  input: string,
): { url: string; countryCode: string; slug: string } | undefined {
  if (!URL.canParse(input)) return undefined;
  const url = new URL(input);
  if (url.protocol !== 'https:' || !BOOKING_HOSTS.has(url.hostname)) return undefined;
  const match = BOOKING_PATH.exec(url.pathname);
  if (match === null) return undefined;
  const [, countryCode, slug] = match;
  return {
    url: `${BOOKING_HOTEL_URL_PREFIX}${countryCode}/${slug}.html`,
    countryCode: countryCode!,
    slug: slug!,
  };
}

/**
 * The Russian page of the hotel of a link (stage 10, part 69; task 12 — the owner, 2026-12-08:
 * «надо на русском»): `…/hotel/<country>/<name>.ru.html`, no query; undefined for an address that
 * is no page of a hotel at Booking.com. The language is asked by the address only, never by the
 * browser's headers (the probe of 2026-12-08: the server in Germany got the German page otherwise).
 */
export function bookingRussianPage(input: string): string | undefined {
  const page = normalizeBookingUrl(input);
  return page === undefined
    ? undefined
    : `${BOOKING_HOTEL_URL_PREFIX}${page.countryCode}/${page.slug}.ru.html`;
}

/** The hotel a link is checked against: its names in the catalog, the name of its country. */
export interface BookingHotel {
  name: string;
  latinName?: string | null;
  country: string;
}

/** A link a manager gave is not a page of a hotel at Booking.com (the API answers 400). */
export class BadBookingUrlError extends Error {
  override readonly name = 'BadBookingUrlError';
  constructor() {
    super('the link is not a page of a hotel at Booking.com');
  }
}

export type BookingCheck =
  | { ok: true; url: string }
  | { ok: false; reason: 'not_booking' | 'country_unknown' | 'country_differs' | 'name_differs' };

/**
 * Whether `input` is the page of `hotel` at Booking.com: a page of a hotel, the country's code
 * the hotel's, the name of the path the hotel's — the keys of the names agree (the strict key, or
 * the loose one within the other, LOOSE_KEY_MIN at least: Booking appends the town, writes `&`
 * as `amp`).
 */
export function checkBookingUrl(input: string, hotel: BookingHotel): BookingCheck {
  const link = normalizeBookingUrl(input);
  if (link === undefined) return { ok: false, reason: 'not_booking' };
  const expected = countryCodeOf(hotel.country);
  if (expected === undefined) return { ok: false, reason: 'country_unknown' };
  if (expected !== link.countryCode) return { ok: false, reason: 'country_differs' };
  const words = link.slug.replaceAll('-', ' ');
  const slugStrict = strictKey(words);
  const slugLoose = looseKey(words);
  const keys = hotelNameKeys(hotel.name, hotel.latinName);
  const within = (inner: string, outer: string) =>
    inner.length >= LOOSE_KEY_MIN && outer.includes(inner);
  const agrees =
    keys.strict.has(slugStrict) ||
    (slugLoose !== undefined && keys.loose.has(slugLoose)) ||
    [...keys.loose].some((key) => within(key, slugStrict)) ||
    (slugLoose !== undefined && [...keys.strict].some((key) => within(slugLoose, key)));
  return agrees ? { ok: true, url: link.url } : { ok: false, reason: 'name_differs' };
}
