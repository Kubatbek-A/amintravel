import type { ReplyList } from '../conversations/reply-list.js';
import type { Channel } from '../db/schema.js';
import { readOfferRaw } from '../search/offer-details.js';
import { addDays } from '../search/search-plan.js';
import {
  formatMoney,
  hotelNameForAi,
  placementForAi,
  plain,
  roomForAi,
  supplierCase,
} from './ai-format.js';
import { offerLabel, type ShownOffer } from './conversation-offers.js';
import { splitText } from '../channels/instagram/instagram-text.js';

/*
 * The list of the offers a customer gets (stage 6, part 5g; the owner's corrections of 2026-10-28):
 * written by the code in the agency's own style — the dates, where to and from where, what the
 * price includes, the days and nights, the party, the line of the prices — then each offer: «№1
 * Name 4* (resort)», the meal, the room and the placement as the supplier writes them (its
 * capitals in normal case), the price, one short link of the hotel. The numbers are the places of
 * the offers in the conversation's current list — the very ones the tools and «Сведения хода»
 * read — so the customer's «№2» is the model's. A field the offers differ in (the dates, the
 * nights, the meal) moves from the head of the list to the lines of the offers. Pure functions.
 */

/** What of an offer shown the list reads. */
export type ListedOffer = Pick<
  ShownOffer,
  | 'id'
  | 'index'
  | 'hotelName'
  | 'stars'
  | 'resortName'
  | 'room'
  | 'meal'
  | 'checkIn'
  | 'nights'
  | 'adults'
  | 'childrenAges'
  | 'price'
  | 'currency'
  | 'raw'
>;

export interface OfferListInput {
  /**
   * The hotels of `search_tours`, the variants of one hotel of `get_hotel_variants`, or the dates
   * of one hotel of `find_hotel_tours` (stage 9, part 1).
   */
  kind: ReplyList['kind'];
  /** The offers of the current list of the conversation. */
  offers: readonly ListedOffer[];
  /** The link of the hotel of each offer, by its id: Booking.com, else the page at Kompas. */
  links: ReadonlyMap<string, string | null>;
  /** Where to, in the head of the list (`Хайнань из Бишкека`); null — not said. */
  place: string | null;
  /** What the list is of (`ReplyList.key`) when not its kind and place: the destination searched. */
  key?: string;
  /** The rating of the guests of each hotel at Booking.com, by the id of the offer (part 5i). */
  ratings?: ReadonlyMap<string, { score: number; reviews: number | null }>;
  /** The city of the departure; null — not said. */
  departure: string | null;
  /**
   * The channel the list goes to (stage 9, part 3): Instagram gets the short list in parts
   * (instagramList); none — WhatsApp's.
   */
  channel?: Channel;
}

/** The most bytes of UTF-8 a part of a list of Instagram has: under the channel's 1000. */
export const INSTAGRAM_LIST_PART_MAX_BYTES = 950;
/** The most parts a list of Instagram goes in: more ran into its limit (code 4). */
export const INSTAGRAM_LIST_MAX_PARTS = 3;

/** The line of the prices of every list, in the owner's words: the AI does not repeat it. */
export const PRICE_LINE = '💰 цены актуальны на момент просчёта';
/**
 * What a package of both suppliers includes besides the flight and the meal (the owner, 2026-10-27
 * and 2026-10-28: «Состав пакета» of the site — a group transfer, the medical insurance).
 */
export const PACKAGE_LINES: readonly string[] = [
  '🚗 групповой трансфер аэропорт–отель–аэропорт',
  '➕ медицинская страховка',
];
/** Between the meal and the room on the line of an offer, as the agency writes it. */
const ROOM_GAP = '    ';
/** The meal of the head of a list whose offers have different meals. */
const MEALS_DIFFER = '🍽️ питание — у каждого варианта своё, указано в его строке';

/** The form of a word for `n`: 1 ночь, 2 ночи, 5 ночей (11–14 — the third). */
export function plural(n: number, one: string, few: string, many: string): string {
  const tens = n % 100;
  const units = n % 10;
  if (tens >= 11 && tens <= 14) return many;
  if (units === 1) return one;
  if (units >= 2 && units <= 4) return few;
  return many;
}

/** `2026-12-28` → `28.12.2026`. */
export function dayOf(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${day}.${month}.${year}`;
}

const capitalize = (text: string): string =>
  `${text.charAt(0).toLocaleUpperCase('ru')}${text.slice(1)}`;

/**
 * A link of a hotel as the customer gets it: `https://` only, without the query and the fragment
 * (the trackers of a shared link of Booking.com, an anchor of a page); null for anything else.
 */
export function customerLink(url: string | null | undefined): string | null {
  if (url === null || url === undefined || !URL.canParse(url)) return null;
  const parsed = new URL(url);
  return parsed.protocol === 'https:' ? `${parsed.origin}${parsed.pathname}` : null;
}

/**
 * The airline of a tour of SAMO (`price.tour`, kept as `offers.raw.tour`): the name in its last
 * brackets after a tag of capitals — «HN: Санья из Алматы (BLOCK: Air Astana)», «AE: Дубай из
 * Бишкека (GDS: Flydubai)», «HN: Санья из Бишкека (BLOCK: SCAT) - раннее заселение» (a note after
 * the brackets: part 5h); undefined when the tour has no such brackets (a resort in brackets is
 * not an airline).
 */
export function airlineOf(tour: string | null | undefined): string | undefined {
  if (tour === null || tour === undefined) return undefined;
  const name = /\(\s*[A-Z]{2,12}\s*:\s*([^()]{2,40}?)\s*\)(?:\s*[-–,].*)?$/u.exec(
    plain(tour, 200),
  )?.[1];
  if (name === undefined || !/[A-Za-z]/.test(name)) return undefined;
  // A short name of capitals is the airline's own («SCAT»), not the supplier's capitals.
  return /^[A-Z]{2,5}$/u.test(name) ? name : supplierCase(name);
}

/** The class of a flight of SAMO (`freights.econom.class`) in words; undefined for another. */
export function flightClassWords(flightClass: string | null | undefined): string | undefined {
  const code = (flightClass ?? '').trim().toUpperCase();
  if (code.startsWith('ECONOM')) return 'эконом';
  if (code.startsWith('BUSINES')) return 'бизнес';
  if (code.startsWith('COMFORT')) return 'комфорт';
  if (code.startsWith('PREMIUM')) return 'премиум';
  return undefined;
}

/** The meals by their codes, in the words of the agency (`BB` — «питание на базе завтрака»). */
const MEAL_WORDS: Record<string, string> = {
  RO: 'без питания',
  OB: 'без питания',
  'ROOM ONLY': 'без питания',
  BB: 'питание на базе завтрака',
  HB: 'полупансион (завтрак и ужин)',
  FB: 'полный пансион (завтрак, обед и ужин)',
  AI: 'всё включено',
  'ALL INCLUSIVE': 'всё включено',
  UAI: 'ультра всё включено',
  'ULTRA ALL INCLUSIVE': 'ультра всё включено',
};

/** A meal of the supplier in words; an unknown one as the supplier writes it. */
export function mealWords(meal: string): string {
  const said = plain(meal, 40);
  const code = said.toUpperCase().replace(/\+/g, '').trim();
  return MEAL_WORDS[code] ?? `питание ${supplierCase(said)}`;
}

/** The party: «2 взрослых, 1 ребёнок (7 лет)», «1 взрослый, 2 ребёнка (до 1 и 4 года)». */
export function partyWords(adults: number, childrenAges: readonly number[]): string {
  const grown = `${adults} ${adults === 1 ? 'взрослый' : 'взрослых'}`;
  if (childrenAges.length === 0) return grown;
  const count = childrenAges.length;
  const ages = childrenAges.map((age) => (age === 0 ? 'до 1' : String(age)));
  const last = childrenAges.at(-1)!;
  const said = ages.length === 1 ? ages[0]! : `${ages.slice(0, -1).join(', ')} и ${ages.at(-1)!}`;
  const unit = last === 0 ? 'года' : plural(last, 'год', 'года', 'лет');
  return `${grown}, ${count} ${plural(count, 'ребёнок', 'ребёнка', 'детей')} (${said} ${unit})`;
}

/**
 * The days and the nights of a tour: «9 дней / 8 ночей»; with fewer nights in the hotel —
 * «(в отеле 7 ночей — перелёт ночной)» (stage 6, part 5d: a night flight, not a mistake).
 */
export function nightsWords(nights: number, hotelNights?: number): string {
  const days = nights + 1;
  const tour = `${days} ${plural(days, 'день', 'дня', 'дней')} / ${nights} ${plural(nights, 'ночь', 'ночи', 'ночей')}`;
  return hotelNights === undefined || hotelNights >= nights
    ? tour
    : `${tour} (в отеле ${hotelNights} ${plural(hotelNights, 'ночь', 'ночи', 'ночей')} — перелёт ночной)`;
}

/** «из Бишкека», «из Алматы», «из Астаны»: the city of the departure after «из». */
export function fromCity(city: string): string {
  const name = capitalize(plain(city, 60));
  if (/[бвгджзклмнпрстфхцчшщ]$/u.test(name)) return `из ${name}а`;
  if (/[гкхжчшщ]а$/u.test(name)) return `из ${name.slice(0, -1)}и`;
  if (/а$/u.test(name)) return `из ${name.slice(0, -1)}ы`;
  return `из ${name}`;
}

/** «Tianze Beach Resort 4* (Санья бэй)»: the name in normal case, the stars, the resort. */
function hotelTitle(offer: ListedOffer): string {
  const stars = offer.stars === null ? '' : ` ${offer.stars}*`;
  const resort = plain(offer.resortName);
  return `${hotelNameForAi(offer.hotelName)}${stars}${resort === '' ? '' : ` (${supplierCase(resort)})`}`;
}

/** «BB    Deluxe Twin bed Room / DBL+EXB»: the meal, the room and the placement of the supplier. */
function roomLine(offer: ListedOffer, placement: string | undefined): string {
  const meal = supplierCase(plain(offer.meal, 40));
  const stay = [roomForAi(offer.room), placementForAi(placement)]
    .filter((part) => part !== null && part !== '')
    .join(' / ');
  return [meal, stay].filter((part) => part !== '').join(ROOM_GAP);
}

/** The dates and nights of an offer: the departure, the return, the nights of the tour and the hotel. */
interface Stay {
  from: string;
  to: string;
  nights: number;
  hotelNights: number | undefined;
}

const stayKey = (stay: Stay): string =>
  `${stay.from}|${stay.to}|${stay.nights}|${stay.hotelNights ?? ''}`;
const datesOf = (stay: Stay): string => `${dayOf(stay.from)}-${dayOf(stay.to)}`;

/** The same value of every item, or undefined when they differ or one has none. */
function common<T>(values: readonly (T | undefined)[]): T | undefined {
  const [first] = values;
  return first !== undefined && values.every((value) => value === first) ? first : undefined;
}

/**
 * The text of the list: the head, then each offer under its place in the current list (`index`),
 * in the order of the places, a blank line before each. Empty for no offers.
 */
export function offerListText(input: OfferListInput): string {
  const offers = [...input.offers].sort((a, b) => a.index - b.index);
  const first = offers[0];
  if (first === undefined) return '';
  const raws = offers.map((offer) => readOfferRaw(offer.raw));
  if (input.kind === 'hotel_dates') return hotelDatesText(input, offers, raws);
  const stays = offers.map((offer, at): Stay => {
    const checkOut = raws[at]!.checkOut;
    return {
      from: offer.checkIn,
      to:
        checkOut !== undefined && checkOut > offer.checkIn
          ? checkOut
          : addDays(offer.checkIn, offer.nights),
      nights: offer.nights,
      hotelNights: raws[at]!.hotelNights,
    };
  });
  const oneStay = new Set(stays.map(stayKey)).size === 1;
  const oneMeal = new Set(offers.map((offer) => supplierCase(plain(offer.meal, 40)))).size === 1;
  const departure = input.departure?.trim() ? fromCity(input.departure) : null;

  const lines: string[] = [];
  if (oneStay) {
    lines.push(datesOf(stays[0]!));
  } else {
    const days = stays.map((stay) => stay.from).sort();
    lines.push(`Вылет с ${dayOf(days[0]!)} по ${dayOf(days.at(-1)!)}`);
  }
  if (input.kind === 'variants') {
    lines.push(`${hotelTitle(first)}${departure === null ? '' : `, вылет ${departure}`}`);
    // One hotel: its link once, under its name.
    const link = offers
      .map((offer) => customerLink(input.links.get(offer.id)))
      .find((found) => found !== null);
    if (link !== undefined && link !== null) lines.push(link);
  } else if (input.place?.trim()) {
    lines.push(`${capitalize(plain(input.place, 60))}${departure === null ? '' : ` ${departure}`}`);
  } else if (departure !== null) {
    lines.push(`Вылет ${departure}`);
  }
  const airline = common(raws.map((raw) => airlineOf(raw.tour)));
  const flightClass = common(raws.map((raw) => flightClassWords(raw.flightClass)));
  const flight = [airline, flightClass].filter((part) => part !== undefined).join(', ');
  lines.push(
    'В стоимость входит:',
    `✈️ авиаперелёт${flight === '' ? '' : ` (${flight})`}`,
    ...PACKAGE_LINES,
    oneMeal ? `🍽️ ${mealWords(first.meal)}` : MEALS_DIFFER,
  );
  if (oneStay) lines.push(`📆 ${nightsWords(stays[0]!.nights, stays[0]!.hotelNights)}`);
  lines.push(`👫 ${partyWords(first.adults, first.childrenAges)}`, PRICE_LINE);

  for (const [at, offer] of offers.entries()) {
    const room = roomLine(offer, raws[at]!.placement);
    lines.push('');
    if (input.kind === 'variants') {
      lines.push(`${offerLabel(offer.index)} ${room}`);
    } else {
      lines.push(`${offerLabel(offer.index)} ${hotelTitle(offer)}`, room);
    }
    if (!oneStay) {
      const stay = stays[at]!;
      lines.push(`📅 ${datesOf(stay)}, ${nightsWords(stay.nights, stay.hotelNights)}`);
    }
    // The time of the flight there, when the data of the tour has it (stage 9, part 3).
    const time = raws[at]!.departureTimes?.[0];
    if (time !== undefined) lines.push(`🕐 вылет ${shortDayOf(offer.checkIn)} в ${time}`);
    // The airline of each tour when they differ (part 5i — the owner: «сразу указывал перелёты»).
    const ownAirline = airline === undefined ? airlineOf(raws[at]!.tour) : undefined;
    if (ownAirline !== undefined) lines.push(`✈️ ${ownAirline}`);
    lines.push(formatMoney(offer.price, offer.currency));
    const rating = input.kind === 'hotels' ? input.ratings?.get(offer.id) : undefined;
    if (rating !== undefined) lines.push(ratingLine(rating));
    if (input.kind === 'hotels') {
      const link = customerLink(input.links.get(offer.id));
      if (link !== null) lines.push(link);
    }
  }
  return lines.join('\n');
}

/** `2026-01-12` → `12.01`: a date of a list of one hotel, its year in the head. */
const shortDayOf = (iso: string): string => dayOf(iso).slice(0, 5);
/** «вылет 01:40» of an offer whose tour gives the time of the flight there (stage 9, part 3). */
const timeWords = (offer: ListedOffer): string[] => {
  const time = readOfferRaw(offer.raw).departureTimes?.[0];
  return time === undefined ? [] : [`вылет ${time}`];
};

/**
 * The list of the dates of one hotel (stage 9, part 1: `find_hotel_tours`): the head — the hotel
 * with its stars and resort, from where, its one link, what the price includes (the meal and the
 * room too, when every offer has the same), the party and the line of the prices — then one line
 * an offer: «№1 12.01 — 7 ночей, AI, Standard — 1 234 USD», the meal and the room left out when the
 * head has them.
 */
function hotelDatesText(
  input: OfferListInput,
  offers: readonly ListedOffer[],
  raws: readonly ReturnType<typeof readOfferRaw>[],
): string {
  const first = offers[0]!;
  const departure = input.departure?.trim() ? fromCity(input.departure) : null;
  const meals = offers.map((offer) => supplierCase(plain(offer.meal, 40)));
  const rooms = offers.map((offer, at) => roomLine({ ...offer, meal: '' }, raws[at]!.placement));
  const oneMeal = new Set(meals).size === 1;
  const oneRoom = new Set(rooms).size === 1 && rooms[0] !== '';
  const airline = common(raws.map((raw) => airlineOf(raw.tour)));
  const flightClass = common(raws.map((raw) => flightClassWords(raw.flightClass)));
  const flight = [airline, flightClass].filter((part) => part !== undefined).join(', ');
  const lines: string[] = [
    `${hotelTitle(first)}${departure === null ? '' : `, вылет ${departure}`}`,
  ];
  const link = offers
    .map((offer) => customerLink(input.links.get(offer.id)))
    .find((found) => found !== null);
  if (link !== undefined && link !== null) lines.push(link);
  lines.push(
    'В стоимость входит:',
    `✈️ авиаперелёт${flight === '' ? '' : ` (${flight})`}`,
    ...PACKAGE_LINES,
    oneMeal ? `🍽️ ${mealWords(first.meal)}` : MEALS_DIFFER,
  );
  if (oneRoom) lines.push(`🛏️ ${rooms[0]!}`);
  lines.push(`👫 ${partyWords(first.adults, first.childrenAges)}`, PRICE_LINE, '');
  for (const [at, offer] of offers.entries()) {
    const stay = [
      `${offer.nights} ${plural(offer.nights, 'ночь', 'ночи', 'ночей')}`,
      ...(oneMeal ? [] : [meals[at]!]),
      ...(oneRoom || rooms[at] === '' ? [] : [rooms[at]!]),
    ].join(', ');
    lines.push(
      `${offerLabel(offer.index)} ${[shortDayOf(offer.checkIn), ...timeWords(offer)].join(', ')} — ${stay} — ${formatMoney(offer.price, offer.currency)}`,
    );
  }
  return lines.join('\n');
}

/** «⭐ 9,3/10 на Booking.com (1 321 отзыв)»: the rating of the guests of a hotel (part 5i). */
export function ratingLine(rating: { score: number; reviews: number | null }): string {
  const score = rating.score.toFixed(1).replace('.', ',');
  const reviews =
    rating.reviews === null
      ? ''
      : ` (${rating.reviews.toLocaleString('ru-RU').replace(/\s/gu, ' ')} ${reviewsWord(rating.reviews)})`;
  return `⭐ ${score}/10 на Booking.com${reviews}`;
}

/** «отзыв», «отзыва», «отзывов» by the number. */
function reviewsWord(count: number): string {
  const tens = count % 100;
  const ones = count % 10;
  if (tens >= 11 && tens <= 14) return 'отзывов';
  if (ones === 1) return 'отзыв';
  if (ones >= 2 && ones <= 4) return 'отзыва';
  return 'отзывов';
}

const bytesOf = (text: string): number => Buffer.byteLength(text, 'utf8');

/**
 * The blocks in parts of at most INSTAGRAM_LIST_PART_MAX_BYTES each, a blank line between two
 * blocks of a part, the head with the first block, the tail with the last; null when they take
 * more than INSTAGRAM_LIST_MAX_PARTS parts.
 */
function packParts(blocks: readonly string[]): string[] | null {
  const parts: string[] = [];
  let current = '';
  for (const block of blocks) {
    const joined = current === '' ? block : `${current}\n\n${block}`;
    if (current === '' || bytesOf(joined) <= INSTAGRAM_LIST_PART_MAX_BYTES) {
      current = joined;
    } else {
      parts.push(current);
      current = block;
    }
  }
  if (current !== '') parts.push(current);
  return parts.length <= INSTAGRAM_LIST_MAX_PARTS ? parts : null;
}

/**
 * The list of hotels of Instagram (stage 9, part 3; the audit of 2026-11-13: a list of 2 600
 * characters went in six parts, and the channel's limit stopped it at the third): the head — where
 * to, from where, the party; each hotel in three lines — «№1 Name 5★ — resort», «28.12, 7 ночей,
 * meal in words, room», «price · ⭐ rating · link»; what the price includes in one line at the end.
 * The parts cut at the hotels only; when three parts cannot hold them all, the last places go —
 * the dearest, the list being by price — and `count` says how many are listed.
 */
function instagramHotels(input: OfferListInput, offers: readonly ListedOffer[]): ReplyList {
  const first = offers[0]!;
  const raws = offers.map((offer) => readOfferRaw(offer.raw));
  const departure = input.departure?.trim() ? fromCity(input.departure) : null;
  const where = [input.place?.trim() ? capitalize(plain(input.place, 60)) : null, departure ?? null]
    .filter((part) => part !== null)
    .join(' ');
  const head = [where, partyWords(first.adults, first.childrenAges)]
    .filter((part) => part !== '')
    .join(', ');
  const airline = common(raws.map((raw) => airlineOf(raw.tour)));
  const flightClass = common(raws.map((raw) => flightClassWords(raw.flightClass)));
  const flight = [airline, flightClass].filter((part) => part !== undefined).join(', ');
  const tail = `В стоимость входит: авиаперелёт${flight === '' ? '' : ` (${flight})`}, трансфер, медицинская страховка. ${PRICE_LINE}`;
  const blocks = offers.map((offer) => {
    const stars = offer.stars === null ? '' : ` ${offer.stars}★`;
    const resort = plain(offer.resortName);
    const room = roomForAi(offer.room);
    const rating = input.ratings?.get(offer.id);
    const link = customerLink(input.links.get(offer.id));
    return [
      `${offerLabel(offer.index)} ${hotelNameForAi(offer.hotelName)}${stars}${resort === '' ? '' : ` — ${supplierCase(resort)}`}`,
      [
        shortDayOf(offer.checkIn),
        ...timeWords(offer),
        `${offer.nights} ${plural(offer.nights, 'ночь', 'ночи', 'ночей')}`,
        mealWords(offer.meal),
        ...(room === '' ? [] : [room]),
      ].join(', '),
      [
        formatMoney(offer.price, offer.currency),
        ...(rating === undefined ? [] : [`⭐ ${rating.score.toFixed(1).replace('.', ',')}/10`]),
        ...(link === null ? [] : [link]),
      ].join(' · '),
    ].join('\n');
  });
  for (let count = offers.length; count >= 1; count -= 1) {
    const parts = packParts([head, ...blocks.slice(0, count), tail]);
    if (parts !== null || count === 1) {
      const sent = parts ?? [[head, blocks[0]!, tail].join('\n\n')];
      return { kind: input.kind, text: sent.join('\n\n'), parts: sent, count };
    }
  }
  /* c8 ignore next */
  throw new Error('unreachable');
}

/** The list a reply comes with (ReplyList); null for no offers. */
export function offerList(input: OfferListInput): ReplyList | null {
  const place = input.place?.trim().toLowerCase();
  const key = input.key ?? (place ? `${input.kind}:${place}` : undefined);
  const keyed = key === undefined ? {} : { key };
  if (input.channel === 'instagram' && input.offers.length > 0) {
    const offers = [...input.offers].sort((a, b) => a.index - b.index);
    if (input.kind === 'hotels') return { ...instagramHotels(input, offers), ...keyed };
    // The variants and the dates of one hotel are a line or two each: cut at the lines.
    const text = offerListText(input);
    const parts = splitText(text, INSTAGRAM_LIST_PART_MAX_BYTES);
    return { kind: input.kind, ...keyed, text: parts.join('\n\n'), parts, count: offers.length };
  }
  const text = offerListText(input);
  if (text === '') return null;
  return {
    kind: input.kind,
    ...keyed,
    text,
    count: input.offers.length,
  };
}
