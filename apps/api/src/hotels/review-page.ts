import { checkBookingUrl, normalizeBookingUrl } from './booking-url.js';

/*
 * The page of a hotel with the reviews of its guests (stage 6, part 5h; the owner's test of
 * 2026-11-02 — «нужно находить отели в букинге обязательно… чтобы это был корректный отель»):
 * Booking.com, else Trip.com. The web search of OpenAI gives the results it saw — the address and
 * the title of each page, the data of the search engine, not the model's words — and the page the
 * model picked. The code takes a page only when its address is among the results and the name of
 * its title is the hotel's: Booking.com names its pages by its own slugs («Milana Beach Resort» is
 * `chez-carole-beach-resort-phu-quoc`), so the title, not the address, says the hotel. Nothing of
 * the sites is read by us. Pure functions.
 */

export type ReviewSite = 'booking' | 'trip';

/** A page of one hotel at a site of reviews in its canonical form. */
export interface ReviewPage {
  site: ReviewSite;
  url: string;
  /** The country of a page of Booking.com (`/hotel/<country>/`). */
  countryCode?: string;
}

/** `us.trip.com`, `www.trip.com`, `trip.com`. */
const TRIP_HOST = /^(?:[a-z]{2,3}\.)?trip\.com$/;
/** `/hotels/sanya-hotel-detail-344912/hyton-hotel-sanya/` (or `/hotels/v2/…`, `…/review.html`): the city, the id, the name. */
const TRIP_PATH =
  /^\/hotels\/(?:v2\/)?([a-z0-9-]+)-hotel-detail-(\d+)\/([a-z0-9-]+)\/?(?:review\.html)?$/;

/**
 * A page of a hotel at Booking.com (`normalizeBookingUrl`) or at Trip.com
 * (`https://www.trip.com/hotels/<city>-hotel-detail-<id>/<name>/`, no language, no query) in its
 * canonical form; undefined for anything else.
 */
export function parseReviewPage(input: string): ReviewPage | undefined {
  const booking = normalizeBookingUrl(input);
  if (booking !== undefined) {
    return { site: 'booking', url: booking.url, countryCode: booking.countryCode };
  }
  if (!URL.canParse(input)) return undefined;
  const url = new URL(input);
  if (url.protocol !== 'https:' || !TRIP_HOST.test(url.hostname)) return undefined;
  const match = TRIP_PATH.exec(url.pathname);
  if (match === null) return undefined;
  const [, city, id, name] = match;
  return { site: 'trip', url: `https://www.trip.com/hotels/${city}-hotel-detail-${id}/${name}/` };
}

/**
 * The name and the town of a hotel in the title of its page: Booking.com — «Milana Beach Resort &
 * Spa Phú Quốc, Phú Quốc (updated prices 2026)»; Trip.com — «Hyton Hotel Sanya (Sanya) - 2026
 * Prices, Reviews & Deals | Trip.com», «KLC Holidays Phu Quoc Hotel в г. Фукуок - 2026, цены… |
 * Trip.com», «Achillion Hotel, Trikala: 2026 Deals | Trip.com». The whole title is the name when
 * it has no such parts.
 */
export function titleParts(site: ReviewSite, title: string): { name: string; town: string } {
  const text = title.replace(/\s+/gu, ' ').trim();
  if (site === 'booking') {
    const match = /^(.+),\s*([^,()]+?)\s*(?:\([^()]*\))?\s*$/u.exec(text);
    if (match !== null) return { name: match[1]!.trim(), town: match[2]!.trim() };
    return { name: text, town: '' };
  }
  const bare = text.replace(/\s*[|–-]?\s*Trip\.com\s*$/iu, '');
  for (const pattern of [
    /^(.+?)\s+в\s+г\.\s+(.+?)(?:\s+[-–]\s.*)?$/u,
    /^(.+?)\s*\(([^()]+)\)\s*(?:[-–:].*)?$/u,
    /^(.+),\s*([^,:]+):\s.*$/u,
  ]) {
    const match = pattern.exec(bare);
    if (match !== null) return { name: match[1]!.trim(), town: match[2]!.trim() };
  }
  return { name: bare.replace(/\s+[-–]\s.*$/u, ''), town: '' };
}

/** The words of a name that say nothing of which hotel it is. */
const GENERIC_WORDS = new Set([
  'hotel',
  'hotels',
  'resort',
  'resorts',
  'spa',
  'and',
  'the',
  'by',
  'a',
  'an',
  'of',
]);

/** The words of a name in Latin letters, lower case, the marks of the letters dropped («Phú Quốc» → phu, quoc). */
export function nameWords(text: string): string[] {
  return (
    text
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[đĐ]/gu, 'd')
      .toLowerCase()
      .replace(/&/gu, ' and ')
      .replace(/['’`]/gu, '')
      .split(/[^a-z0-9]+/u)
      .filter((word) => word !== '')
      // One word in the plural or not («KLC Holiday» — «KLC Holidays»).
      .map((word) => (word.length > 3 && /[^s]s$/u.test(word) ? word.slice(0, -1) : word))
  );
}

/**
 * How the name of a page agrees with a name of the hotel, without the generic words and the words
 * of the page's towns (Booking.com adds the town, the catalog often has it; every title of the
 * page names it — «Phú Quốc», «Фукуок»): `same` — the same words, written together or apart
 * («Gentl Grown» — «Gentlgrown»); `within` — every word of ours on the page, and at most two more
 * there, none a number (another branch: «TH Luxury 2»); undefined — another hotel. `words` — how
 * many words of ours count.
 */
export function nameAgreement(
  ours: string,
  page: string,
  towns: string | readonly string[],
): { level: 'same' | 'within'; words: number } | undefined {
  const skip = new Set([
    ...GENERIC_WORDS,
    ...(typeof towns === 'string' ? [towns] : towns).flatMap(nameWords),
  ]);
  const mine = nameWords(ours).filter((word) => !skip.has(word));
  const theirs = nameWords(page).filter((word) => !skip.has(word));
  if (mine.length === 0 || theirs.length === 0) return undefined;
  if (mine.join('') === theirs.join('')) return { level: 'same', words: mine.length };
  const own = new Set(mine);
  const onPage = new Set(theirs);
  const more = theirs.filter((word) => !own.has(word));
  if (
    mine.every((word) => onPage.has(word)) &&
    more.length <= 2 &&
    more.every((word) => !/^\d+$/u.test(word))
  ) {
    return { level: 'within', words: mine.length };
  }
  return undefined;
}

/** A result of the web search: the address, the title and the text of a page (both may be missing). */
export interface SearchResultPage {
  url: string;
  title: string | null;
  /** The text the search engine keeps of the page (stage 6, part 5i: the rating of the guests). */
  snippet?: string | null;
}

/** The rating of the guests of a hotel on a site: out of 10, and how many reviews. */
export interface ReviewRating {
  score: number;
  reviews: number | null;
}

const number = (text: string): number => Number(text.replace(/[\s,\u00a0\u202f]/gu, ''));
const score = (text: string): number => Number(text.replace(',', '.'));

/**
 * The rating of the guests in the text the search engine keeps of a page (stage 6, part 5i — the
 * owner: «опирался на сайты с отзывами… рейтингом от 8»): Booking.com — «Rated: Wonderful 9.3 –
 * based on 1,321 reviews», «Оценка Достаточно хорошо 6.7 на основании 293 отзывов»; Trip.com —
 * «9.3/10», «based on 131 reviews», «All 1,041 reviews», «по 626 отзывам». Undefined when the text
 * says none; a score out of 0–10 is none.
 */
export function ratingOf(site: ReviewSite, snippet: string): ReviewRating | undefined {
  const text = snippet.replace(/\s+/gu, ' ');
  let found: { score: number; reviews: number | null } | undefined;
  if (site === 'booking') {
    const english =
      /Rated:?\s*[A-Za-z ]*?(\d{1,2}(?:[.,]\d)?)\s*[–,-]?\s*based on ([\d,]+) reviews/u.exec(text);
    const russian =
      /Оценка\s+[^\d]*?(\d{1,2}(?:[.,]\d)?)\s+на основании\s+([\d\s\u00a0]+?)\s+отзыв/u.exec(text);
    const match = english ?? russian;
    if (match !== null) found = { score: score(match[1]!), reviews: number(match[2]!) };
  } else {
    const match = /(\d{1,2}(?:[.,]\d)?)\s*\/\s*10\b/u.exec(text);
    if (match !== null) {
      const reviews =
        /(?:All|Все)\s+([\d,\s\u00a0]+?)\s+(?:reviews|отзыв)/u.exec(text) ??
        /(?:based on|from)\s+([\d,]+)\s+(?:reviews|guests|travell?ers)/u.exec(text) ??
        /по\s+([\d\s\u00a0]+?)\s+отзыв/u.exec(text);
      found = { score: score(match[1]!), reviews: reviews === null ? null : number(reviews[1]!) };
    }
  }
  if (found === undefined || !(found.score >= 0 && found.score <= 10)) return undefined;
  return {
    score: found.score,
    reviews: found.reviews !== null && Number.isFinite(found.reviews) ? found.reviews : null,
  };
}

/** The rating of a page of a hotel: the first the results of its address give; undefined for none. */
export function pageRating(
  site: ReviewSite,
  url: string,
  results: readonly SearchResultPage[],
): ReviewRating | undefined {
  for (const result of results) {
    if (parseReviewPage(result.url)?.url !== url || !result.snippet) continue;
    const rating = ratingOf(site, result.snippet);
    if (rating !== undefined) return rating;
  }
  return undefined;
}

/** The hotel the page must be of: its names (the catalog's, its Latin one, its former ones), its country. */
export interface ReviewHotel {
  names: readonly string[];
  /** The country as the catalog names it (Russian) — Booking.com puts its code in the address. */
  country: string;
  /** The ISO code of the country; undefined when the agency's list has none (COUNTRY_CODES). */
  countryCode: string | undefined;
}

export type ReviewPick =
  | { ok: true; url: string }
  | { ok: false; reason: 'no_page' | 'country_differs' | 'name_differs' | 'ambiguous' };

/**
 * The page of the hotel at `site` among the results of a search, or why there is none. A page
 * counts when its address is among the results (the model's own address is never taken) and of
 * the hotel's country (Booking.com) and either its name is the same as the hotel's in two words at
 * least, or the model picked it and its name agrees (`same`, `within`, or — Booking.com — the
 * words of its address: `checkBookingUrl`). Two different pages that count: the model's pick of
 * them, else none (`ambiguous`).
 */
export function pickReviewPage(input: {
  site: ReviewSite;
  results: readonly SearchResultPage[];
  picked: string | null;
  hotel: ReviewHotel;
}): ReviewPick {
  const pages = new Map<string, { page: ReviewPage; titles: string[] }>();
  for (const result of input.results) {
    const page = parseReviewPage(result.url);
    if (page === undefined || page.site !== input.site) continue;
    const known = pages.get(page.url) ?? { page, titles: [] };
    if (result.title !== null && result.title.trim() !== '') known.titles.push(result.title);
    pages.set(page.url, known);
  }
  if (pages.size === 0) return { ok: false, reason: 'no_page' };
  const picked = input.picked === null ? undefined : parseReviewPage(input.picked)?.url;
  const inCountry = [...pages.values()].filter(
    ({ page }) => page.site !== 'booking' || page.countryCode === input.hotel.countryCode,
  );
  if (inCountry.length === 0) return { ok: false, reason: 'country_differs' };
  const counted = inCountry.filter(({ page, titles }) => {
    let best: { level: 'same' | 'within'; words: number } | undefined;
    const parts = titles.map((title) => titleParts(input.site, title));
    const towns = parts.map((part) => part.town);
    for (const { name: pageName } of parts) {
      for (const name of input.hotel.names) {
        const agreement = nameAgreement(name, pageName, towns);
        if (agreement === undefined) continue;
        if (
          best === undefined ||
          (agreement.level === 'same' && (best.level !== 'same' || agreement.words > best.words))
        ) {
          best = agreement;
        }
      }
    }
    if (best?.level === 'same' && best.words >= 2) return true;
    if (page.url !== picked) return false;
    if (best !== undefined) return true;
    return (
      page.site === 'booking' &&
      input.hotel.names.some(
        (name) => checkBookingUrl(page.url, { name, country: input.hotel.country }).ok,
      )
    );
  });
  if (counted.length === 1) return { ok: true, url: counted[0]!.page.url };
  if (counted.length > 1) {
    const chosen = counted.find(({ page }) => page.url === picked);
    return chosen === undefined
      ? { ok: false, reason: 'ambiguous' }
      : { ok: true, url: chosen.page.url };
  }
  return { ok: false, reason: 'name_differs' };
}
