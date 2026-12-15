import type { ExcursionTourDate } from '@amin/contracts';
import type { ReplyList } from '../conversations/reply-list.js';
import type { Channel } from '../db/schema.js';
import type { ExcursionPosterData, ExcursionTourData } from '../excursions/excursion-tours.js';
import { normalizeName } from '../search/search-plan.js';
import { formatMoney } from './ai-format.js';
import {
  dayOf,
  fromCity,
  INSTAGRAM_LIST_MAX_PARTS,
  INSTAGRAM_LIST_PART_MAX_BYTES,
  plural,
} from './offer-list.js';

/*
 * The agency's excursion tours for the AI (stage 10, part 97; the owner, 2026-12-12): the list the
 * customer gets, written by the code in one template as the lists of the hotels are (the model lists
 * nothing itself); what the model reads of a tour — never the receiving company (the owner:
 * «Партнеров не называть а только название туров») nor the managers' note; the dates of a tour
 * shown; the line of the turn naming the countries that have tours, and the question of the kind of
 * the rest asked first (the owner: «Задавать все кто хочет в турцию»). Pure functions.
 */

/** The dates of a tour a list names at most. */
export const EXCURSION_DATES_SHOWN = 6;
/** The dates nearest to the customer's window a list names when none is in it. */
export const EXCURSION_DATES_NEAR = 3;
/** The longest «what is included» of a list. */
export const EXCURSION_INCLUDES_IN_LIST = 300;
/** The longest program the model reads (a PDF of the partner is 15–23 thousand characters). */
export const EXCURSION_PROGRAM_FOR_AI = 24_000;
/** The head of the list the customer gets: the context knows the list went by it (offersShown). */
export const EXCURSION_LIST_HEAD = '🗺️ Экскурсионные туры:';
/** The line of the prices of the list: from, of a person, the manager confirms (the owner). */
export const EXCURSION_PRICE_LINE =
  '💰 Цены от, на человека при двухместном размещении. Точную сумму и наличие мест подтвердит менеджер';
/** The head of the dates under a poster (stage 10, part 99): the context knows the poster went. */
export const EXCURSION_POSTER_DATES_HEAD = '🗓️ Даты вылета:';

/** The customer's window of the departure, `YYYY-MM-DD`. */
export interface ExcursionWindow {
  from: string;
  to: string;
}

/** A tour of a list: the dates it names, and whether they are in the customer's window. */
export interface ShownExcursion {
  tour: ExcursionTourData;
  dates: ExcursionTourDate[];
  inWindow: boolean;
}

/** A country with tours, as the line of the turn names it: its first spelling, its tours. */
export interface ExcursionCountry {
  country: string;
  tours: readonly string[];
}

/** Two names of a country are one (`normalizeName`: case, spaces, «ё»). */
export const sameCountry = (a: string, b: string): boolean => normalizeName(a) === normalizeName(b);

/** The key of the name of a tour: without case, quotes and dashes («Бест-комби» — «бест комби»). */
const tourKey = (name: string): string =>
  normalizeName(name)
    .replace(/[«»"'“”„]/gu, '')
    .replace(/\s*[-–—]\s*/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();

/** The long and the middle dash of a manager's text as the short hyphen (the owner, part 25). */
export const shortDashes = (text: string): string => text.replace(/[—–]/gu, '-');

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

/** A word of the name of the receiving company in any of its forms («Наследие» — «Наследия»). */
const partnerWord = (word: string): string => {
  const letters = [...word];
  const last = letters.at(-1) ?? '';
  return letters.length > 4 && /\p{L}/u.test(last)
    ? `${escaped(letters.slice(0, -1).join(''))}\\p{L}{0,3}`
    : escaped(word);
};

/**
 * The text without the name of the receiving company (the owner: «Партнеров не называть»): in any
 * case, form and spacing (a hyphen too), with its quotes, never a piece inside a word; the spaces
 * it leaves behind closed up.
 */
export function withoutPartner(text: string, partner: string | null): string {
  const words =
    partner
      ?.trim()
      .split(/[\s\-–—]+/u)
      .filter((word) => word !== '') ?? [];
  if (words.length === 0) return text;
  const name = new RegExp(
    `[«"“]?(?<![\\p{L}\\d])${words.map(partnerWord).join('[\\s\\-–—]+')}(?![\\p{L}\\d])[»"”]?`,
    'giu',
  );
  return text
    .replace(name, '')
    .replace(/[ \t]{2,}/gu, ' ')
    .replace(/ +([.,;:!?»)])/gu, '$1')
    .split('\n')
    .map((line) => line.trim())
    .filter((line, at, all) => line !== '' || (at > 0 && all[at - 1] !== ''))
    .join('\n')
    .trim();
}

/** The name of a tour as the customer and the model read it: no partner, short hyphens. */
export const tourNameForAi = (tour: ExcursionTourData): string =>
  shortDashes(withoutPartner(tour.name, tour.partner)).replace(/^[\s\-,;:]+|[\s\-,;:]+$/gu, '');

/** A text of the tour as the customer and the model may read it: no partner, short hyphens. */
export const clientText = (text: string, tour: ExcursionTourData): string =>
  shortDashes(withoutPartner(text, tour.partner));

/** A text of lines as one line of a list: the lines joined by «; », their marks dropped. */
function oneLine(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[•·*✓✔-]|\d+[.)])\s*/u, '').trim())
    .filter((line) => line !== '')
    .map((line) => line.replace(/[;,.]$/u, ''))
    .join('; ');
}

/** A text cut to `max` characters, «…» at the cut. */
const cutChars = (text: string, max: number): string =>
  [...text].length <= max
    ? text
    : `${[...text]
        .slice(0, max - 1)
        .join('')
        .trimEnd()}…`;

/** Days from `from` to `to`, `YYYY-MM-DD`. */
const daysFrom = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/**
 * The customer's window of the departure of the two dates a tool takes, either of them alone a day
 * (stage 10, part 100: search_excursion_tours and get_excursion_tour); null — none named.
 */
export function excursionWindow(from: string | null, to: string | null): ExcursionWindow | null {
  const first = from ?? to;
  const last = to ?? from;
  if (first === null || last === null) return null;
  return first <= last ? { from: first, to: last } : { from: last, to: first };
}

/**
 * The dates of a tour a list names (its dates are after today already): those in the customer's
 * window, EXCURSION_DATES_SHOWN at most; none in it — the EXCURSION_DATES_NEAR nearest to it, by
 * day; no window — the first EXCURSION_DATES_SHOWN.
 */
export function datesShown(
  dates: readonly ExcursionTourDate[],
  window: ExcursionWindow | null,
): { dates: ExcursionTourDate[]; inWindow: boolean } {
  if (window === null) return { dates: dates.slice(0, EXCURSION_DATES_SHOWN), inWindow: true };
  const inside = dates.filter((one) => one.departsOn >= window.from && one.departsOn <= window.to);
  if (inside.length > 0) return { dates: inside.slice(0, EXCURSION_DATES_SHOWN), inWindow: true };
  const distance = (one: ExcursionTourDate): number =>
    one.departsOn < window.from
      ? daysFrom(one.departsOn, window.from)
      : daysFrom(window.to, one.departsOn);
  const near = [...dates]
    .sort((a, b) => distance(a) - distance(b) || a.departsOn.localeCompare(b.departsOn))
    .slice(0, EXCURSION_DATES_NEAR)
    .sort((a, b) => a.departsOn.localeCompare(b.departsOn));
  return { dates: near, inWindow: false };
}

/** How much of a tour's block a list writes: Instagram's parts take less. */
interface BlockSize {
  dates: number;
  includes: number | null;
}
const FULL: BlockSize = { dates: EXCURSION_DATES_SHOWN, includes: EXCURSION_INCLUDES_IN_LIST };
const SHORTER: readonly BlockSize[] = [
  FULL,
  { dates: 4, includes: 120 },
  { dates: 3, includes: null },
];

/** The lines of a tour in the list: name, route, city and nights, dates, included, fees. */
function tourBlock(shown: ShownExcursion, size: BlockSize): string[] {
  const { tour } = shown;
  const text = (value: string) => clientText(value, tour);
  const includes =
    tour.includes === null || size.includes === null
      ? null
      : cutChars(oneLine(text(tour.includes)), size.includes);
  return [
    `🚌 ${tourNameForAi(tour)}`,
    `📍 ${text(tour.route)}`,
    `✈️ Вылет ${fromCity(tour.departureCity)}, ${tour.nights} ${plural(tour.nights, 'ночь', 'ночи', 'ночей')}`,
    ...shown.dates
      .slice(0, size.dates)
      .map((one) => `📅 ${dayOf(one.departsOn)} - от ${formatMoney(one.price, one.currency)}`),
    ...(includes === null || includes === '' ? [] : [`✅ Включено: ${includes}`]),
    // The owner: «Про доплаты надо обяз писать» — the fee on arrival with every price told.
    ...(tour.arrivalFee === null
      ? []
      : [`❗ Обязательная доплата по прилёте: ${oneLine(text(tour.arrivalFee))}`]),
    ...(tour.singleFee === null
      ? []
      : [`🛏️ Доплата за одноместное размещение: ${oneLine(text(tour.singleFee))}`]),
  ];
}

const bytesOf = (text: string): number => Buffer.byteLength(text, 'utf8');

/** A text cut to `max` bytes at a line, the last line at a character; «…» at the cut. */
function cutBytes(text: string, max: number): string {
  if (bytesOf(text) <= max) return text;
  let out = '';
  for (const char of text) {
    if (bytesOf(`${out}${char}…`) > max) break;
    out += char;
  }
  return `${out.trimEnd()}…`;
}

/**
 * The list of the excursion tours of a country the customer gets before the reply (ReplyList of
 * the kind `excursions`): the head — the country and the line of the prices, then a block a tour.
 * Instagram (stage 9, part 3: a message of 1000 bytes, three at most) — a tour a message, the head
 * with the first, a block written shorter when it does not fit (fewer dates, «what is included»
 * shorter, then none), the tours past three left out: `listed` — how many tours the list has.
 */
export function excursionList(
  country: string,
  shown: readonly ShownExcursion[],
  channel: Channel | undefined,
): { list: ReplyList; listed: number } {
  const key = excursionListKey(country);
  if (channel !== 'instagram') {
    const text = [
      excursionListHead(country),
      ...shown.map((one) => tourBlock(one, FULL).join('\n')),
    ].join('\n\n');
    return { list: { kind: 'excursions', key, text, count: shown.length }, listed: shown.length };
  }
  const listed = shown.slice(0, INSTAGRAM_LIST_MAX_PARTS);
  const parts = listed.map((one, at) => excursionTourText(one, country, channel, at === 0));
  return {
    list: { kind: 'excursions', key, text: parts.join('\n\n'), parts, count: listed.length },
    listed: listed.length,
  };
}

/** The key of the list of the excursion tours of a country (ReplyList.key). */
export const excursionListKey = (country: string): string => `excursions:${normalizeName(country)}`;

/** The head of the list: the country, the line of the prices. */
const excursionListHead = (country: string): string =>
  [`${EXCURSION_LIST_HEAD} ${shortDashes(country)}`, EXCURSION_PRICE_LINE].join('\n');

/**
 * The block of one tour of the list as a message of its own (stage 10, part 99: a tour without a
 * poster beside the posters), the head before it when `head`: WhatsApp's whole; Instagram's
 * written shorter to fit INSTAGRAM_LIST_PART_MAX_BYTES (fewer dates, «what is included» shorter,
 * then none), cut at last.
 */
export function excursionTourText(
  one: ShownExcursion,
  country: string,
  channel: Channel | undefined,
  head: boolean,
): string {
  const before = head ? `${excursionListHead(country)}\n\n` : '';
  if (channel !== 'instagram') return `${before}${tourBlock(one, FULL).join('\n')}`;
  for (const size of SHORTER) {
    const part = `${before}${tourBlock(one, size).join('\n')}`;
    if (bytesOf(part) <= INSTAGRAM_LIST_PART_MAX_BYTES) return part;
  }
  return cutBytes(
    `${before}${tourBlock(one, SHORTER.at(-1)!).join('\n')}`,
    INSTAGRAM_LIST_PART_MAX_BYTES,
  );
}

/**
 * The customer got a list of the excursion tours in this text (a message of the AI): the head of
 * the list, or the dates of a poster (stage 10, part 99).
 */
export const excursionListShown = (text: string | null | undefined): boolean =>
  (text ?? '').startsWith(EXCURSION_LIST_HEAD) ||
  (text ?? '').includes(EXCURSION_POSTER_DATES_HEAD);

/** The dates of a tour as the model reads them: the day as the list writes it, the price from. */
export const datesForAi = (dates: readonly ExcursionTourDate[]) =>
  dates.map((one) => ({
    date: dayOf(one.departsOn),
    price_from: formatMoney(one.price, one.currency),
  }));

/**
 * A tour of the list as the model reads it (search_excursion_tours): the dates the list names with
 * the price from; `near_dates_asked` — none in the customer's window, these the nearest; `more_dates`
 * — dates of the tour the list does not name (get_excursion_tour gives every one); the fees as the
 * manager wrote them. No partner, no note of the managers.
 */
export function excursionForAi(shown: ShownExcursion, window: ExcursionWindow | null) {
  const { tour } = shown;
  const text = (value: string | null) => (value === null ? null : clientText(value, tour));
  const more = tour.dates.length - shown.dates.length;
  return {
    tour: tourNameForAi(tour),
    route: text(tour.route),
    departure_city: tour.departureCity,
    nights: tour.nights,
    dates: datesForAi(shown.dates),
    ...(window !== null && !shown.inWindow ? { near_dates_asked: true } : {}),
    ...(more > 0 ? { more_dates: more } : {}),
    includes: text(tour.includes),
    arrival_fee: text(tour.arrivalFee),
    single_fee: text(tour.singleFee),
    // «Важно знать» (stage 10, part 99): data of the agency, the partner cut.
    ...(tour.facts == null ? {} : { facts: text(tour.facts) }),
  };
}

/** The dates of `tour` a poster's period holds. */
export const datesOfPoster = (
  tour: ExcursionTourData,
  poster: Pick<ExcursionPosterData, 'startsOn' | 'endsOn'>,
): ExcursionTourDate[] =>
  tour.dates.filter((one) => poster.startsOn <= one.departsOn && one.departsOn <= poster.endsOn);

/**
 * A poster as the model reads it (stage 10, part 99): its title, its period, what the agency says
 * of it (the airline), its dates after today with the price from; never its text (the customer
 * gets it as it is) nor the partner.
 */
export function posterForAi(tour: ExcursionTourData, poster: ExcursionPosterData) {
  return {
    title: clientText(poster.title, tour),
    period: `${dayOf(poster.startsOn)} - ${dayOf(poster.endsOn)}`,
    facts: poster.facts === null ? null : clientText(poster.facts, tour),
    dates: datesForAi(datesOfPoster(tour, poster)),
    // Stage 10, part 100: whether a photo of it can go (none — the model promises none).
    has_photo: poster.photos.length > 0,
  };
}

/** The program of a tour for the model: no partner, short hyphens, EXCURSION_PROGRAM_FOR_AI at most. */
export function excursionProgramForAi(tour: ExcursionTourData): string | null {
  if (tour.program === null) return null;
  return cutChars(clientText(tour.program, tour), EXCURSION_PROGRAM_FOR_AI);
}

/**
 * A tour of get_excursion_tour as the model reads it: every date after today with the price from,
 * what is included, the fees, the program. No partner, no note of the managers.
 */
export function excursionDetailsForAi(tour: ExcursionTourData) {
  const text = (value: string | null) => (value === null ? null : clientText(value, tour));
  return {
    tour: tourNameForAi(tour),
    country: tour.country,
    route: text(tour.route),
    departure_city: tour.departureCity,
    nights: tour.nights,
    dates: datesForAi(tour.dates),
    includes: text(tour.includes),
    arrival_fee: text(tour.arrivalFee),
    single_fee: text(tour.singleFee),
    program: excursionProgramForAi(tour),
    // Stage 10, part 99: «Важно знать» and the posters with their dates and facts.
    ...(tour.facts == null ? {} : { facts: text(tour.facts) }),
    ...((tour.posters ?? []).length === 0
      ? {}
      : { posters: tour.posters!.map((poster) => posterForAi(tour, poster)) }),
  };
}

/**
 * The tour the model names (its name in the list, in other words): the same name without case,
 * quotes and dashes; else the only tour whose name holds the words named, or is held by them.
 */
export function findExcursionTour(
  tours: readonly ExcursionTourData[],
  name: string,
): ExcursionTourData | undefined {
  const asked = tourKey(name);
  if (asked === '') return undefined;
  // The name as the model read it (no partner), or as it is stored.
  const keysOf = (tour: ExcursionTourData): string[] => [
    tourKey(tour.name),
    tourKey(tourNameForAi(tour)),
  ];
  const same = tours.find((tour) => keysOf(tour).includes(asked));
  if (same !== undefined) return same;
  // «Стамбул» of two tours' names: none of them.
  const near = tours.filter((tour) => {
    return keysOf(tour).some((own) => own !== '' && (own.includes(asked) || asked.includes(own)));
  });
  return near.length === 1 ? near[0] : undefined;
}

/** The countries of the tours with their tours, by the first spelling of each country. */
export function excursionCountries(tours: readonly ExcursionTourData[]): ExcursionCountry[] {
  const countries = new Map<string, { country: string; tours: string[] }>();
  for (const tour of tours) {
    const key = normalizeName(tour.country);
    const own = countries.get(key) ?? { country: tour.country, tours: [] };
    own.tours.push(tourNameForAi(tour));
    countries.set(key, own);
  }
  return [...countries.values()];
}

/**
 * The customer named the kind of the rest (the owner: hotel, sea, beach, «всё включено» / an
 * excursion tour, «по городам»; stage 10, part 102: «групповой тур», «только Анталия» — the owner's
 * «рассмотреть только анталию»): the question of the kind is not asked. A resort named alone («в
 * Кемер», «в Анталию») asks it still (part 97: «Задавать все кто хочет в турцию»).
 */
const REST_KIND_SAID =
  /(?<!\p{L})(?:отел\p{L}*|гостиниц\p{L}*|пляж\p{L}*|мор[еяю]\p{L}*|морск\p{L}*|вс[её]\s+включено|ультра\s+вс[её]|all\s+inclusive|экскурси\p{L}*|по\s+городам|автобусн\p{L}*\s+тур\p{L}*|группов\p{L}*\s+тур\p{L}*|только\s+(?:в\s+)?антал(?:ь|и)\p{L}*|деңиз\p{L}*|мейманкана\p{L}*|hotel\p{L}*|beach)(?!\p{L})/iu;
/** A reply of the AI that asked it, or that offered the tours already. */
const REST_KIND_ASKED =
  /экскурси|excursion|по\s+городам|шаар\p{L}*\s+боюнча|тур\p{L}*\s+с\s+гидом|группов\p{L}*\s+тур/iu;
/**
 * The question of part 102 in other words: Antalya after «или» in a question («… или отдых в отеле
 * в Анталии?», «… или только Анталию?»). Antalya of a route or of a remark is no question.
 */
const REST_KIND_ASKED_RESORT = /(?<!\p{L})или\s+(?:\p{L}+\s+){0,5}?антал(?:ь|и)\p{L}*[^.!?\n]*\?/iu;

/**
 * Whether the kind of the rest is known in the conversation (stage 10, part 97): a message of the
 * customer names it (REST_KIND_SAID) or a tour of `countries` by its name; or a reply of the AI
 * asked it (REST_KIND_ASKED: the question names the excursion tour). Asked once — never again.
 */
export function restKindKnown(
  history: readonly { author: string; text: string | null }[],
  countries: readonly ExcursionCountry[],
): boolean {
  const tours = countries.flatMap((one) => one.tours.map(tourKey)).filter((key) => key !== '');
  return history.some((message) => {
    const text = message.text ?? '';
    if (message.author === 'customer') {
      return REST_KIND_SAID.test(text) || tours.some((key) => tourKey(text).includes(key));
    }
    return (
      message.author === 'ai' && (REST_KIND_ASKED.test(text) || REST_KIND_ASKED_RESORT.test(text))
    );
  });
}

/**
 * The countries whose question of the kind names their cities and the hotel's place (stage 10, part
 * 102; the owner, 2026-12-15: «когда спрашивают про турцию то надо спрашивать точнее типо
 * экскурсионный групповой тур по городам или рассмотреть только анталию»). Another country — the
 * question without a place: no resort of it is known to the code, none is made up.
 */
const REST_KIND_PLACES: readonly { country: string; cities: string; hotel: string }[] = [
  { country: 'Турция', cities: 'Турции', hotel: 'в Анталии' },
];

/** The question of the kind of the rest of a country, one question, no price (stage 10, part 102). */
export function restKindQuestion(country: string): string {
  const place = REST_KIND_PLACES.find((one) => sameCountry(one.country, country));
  return place === undefined
    ? 'Вас интересует экскурсионный групповой тур по городам или отдых в отеле на море?'
    : `Вас интересует экскурсионный групповой тур по городам ${place.cities} или отдых в отеле ${place.hotel}?`;
}

/** The months of the periods, January first (excursionPeriods). */
const MONTH_NAMES = [
  'январь',
  'февраль',
  'март',
  'апрель',
  'май',
  'июнь',
  'июль',
  'август',
  'сентябрь',
  'октябрь',
  'ноябрь',
  'декабрь',
] as const;

/**
 * What the question of the dates names (stage 10, part 100; the owner, 13.12.2026: «отправляет
 * сразу про Новый год не узнав дату»): each title of a poster of the tours once — the posters of
 * two tours of one title are one period — with the first and the last of the dates it holds, by
 * time; the months of every date. No price, no tour.
 */
export function excursionPeriods(tours: readonly ExcursionTourData[]): {
  periods: string[];
  months: string[];
} {
  const titled = new Map<string, { title: string; from: string; to: string }>();
  const months = new Set<string>();
  for (const tour of tours) {
    for (const date of tour.dates) {
      const day = date.departsOn;
      months.add(day.slice(0, 7));
      const poster = (tour.posters ?? []).find((one) => one.startsOn <= day && day <= one.endsOn);
      if (poster === undefined) continue;
      const title = clientText(poster.title, tour).trim();
      const key = tourKey(title);
      if (key === '') continue;
      const own = titled.get(key);
      if (own === undefined) {
        titled.set(key, { title, from: day, to: day });
      } else {
        if (day < own.from) own.from = day;
        if (day > own.to) own.to = day;
      }
    }
  }
  return {
    periods: [...titled.values()]
      .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0))
      .map(
        (one) =>
          `«${one.title}»: ${one.from === one.to ? dayOf(one.from) : `${dayOf(one.from)} - ${dayOf(one.to)}`}`,
      ),
    months: [...months]
      .sort()
      .map((month) => `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`),
  };
}

/**
 * The words of the excursion tours in a message (excursionDatesAsked); «групповой» alone too — the
 * answer to the question of the kind of part 102.
 */
const EXCURSION_WORDS =
  /экскурси|excursion|по\s+городам|шаар\p{L}*\s+боюнча|группов|автобусн\p{L}*\s+тур/iu;
/** The other kind of the rest beside them: the question of the kind of part 97. */
const SEA_WORDS = /отел|гостиниц|мор[еяю]|пляж|деңиз|мейманкана/iu;
/** Antalya of the question of part 102 («… или только Анталию?»): of a question only. */
const RESORT_WORDS = /антал(?:ь|и)/iu;
/** «или» of Russian, «же» of Kyrgyz. */
const OR_WORD = /(?<!\p{L})(?:или|же)(?!\p{L})/iu;

/**
 * A question of the dates (stage 10, part 100): «На какие даты вы смотрите?», «Какие даты вам
 * удобны?», «Когда планируете?», «В каком месяце?», «Кайсы даталарга?», «Качан?».
 */
export const EXCURSION_DATES_QUESTION =
  /(?<!\p{L})(?:(?:на|в|по)\s+как\p{L}*\s+(?:дат|числ|месяц|период)|как\p{L}*\s+(?:дат|месяц|период)\p{L}*\s+(?:вам\s+|вы\s+)?(?:удобн|интересн|подход|смотр|рассматр|планир)|когда\s+(?:вы\s+)?(?:планируете|хотите|собираетесь|удобно)|кайсы\s+(?:дата|күн|ай|мезгил)|качан(?!\p{L}))/iu;

/**
 * A sentence of a message offers both kinds of the rest: the question of the kind (part 97); its
 * hotel Antalya in a question (part 102: «Групповой тур по городам или только Анталию?»).
 */
const asksKind = (text: string): boolean =>
  text
    .split(/(?<=[.!?\n])/u)
    .some(
      (sentence) =>
        EXCURSION_WORDS.test(sentence) &&
        OR_WORD.test(sentence) &&
        (SEA_WORDS.test(sentence) || (RESORT_WORDS.test(sentence) && sentence.includes('?'))),
    );

/**
 * Whether the AI asked the dates of the excursion tours (stage 10, part 100: no loop — asked once,
 * search_excursion_tours without dates shows the nearest): `history` newest first, as the context
 * reads it. The dialogue turns to the tours by the customer's words of them or a tour named, or by
 * the AI's words of them or a list of them (not the question of the kind of the rest, part 97: its
 * answer «Экскурсии» answers no dates, the dates asked in it too); after that, a reply of the AI
 * with a «?» and a question of the dates (EXCURSION_DATES_QUESTION). The dates asked of the hotels
 * before do not count.
 */
export function excursionDatesAsked(
  history: readonly { author: string; text: string | null }[],
  countries: readonly ExcursionCountry[],
): boolean {
  const tours = countries.flatMap((one) => one.tours.map(tourKey)).filter((key) => key !== '');
  const namesTour = (text: string): boolean => tours.some((key) => tourKey(text).includes(key));
  let turned = false;
  for (const message of [...history].reverse()) {
    const text = message.text ?? '';
    if (message.author === 'customer') {
      if (EXCURSION_WORDS.test(text) || namesTour(text)) turned = true;
      continue;
    }
    if (message.author !== 'ai' || asksKind(text)) continue;
    if (EXCURSION_WORDS.test(text) || excursionListShown(text) || namesTour(text)) turned = true;
    if (turned && text.includes('?') && EXCURSION_DATES_QUESTION.test(text)) return true;
  }
  return false;
}

/**
 * What the hotels of Antalya are (stage 10, part 102: the owner's «рассмотреть только анталию»): the
 * country searched without a direction — the code asks the resort of the coast (choose_direction);
 * a resort or a city named — it, never Antalya pressed.
 */
const ANTALYA_HOTELS =
  '- Турция: клиент выбрал отдых в отеле в Анталии и курорт не назвал - search_tours по Турции без direction и resorts: код сам предложит курорты (choose_direction); в этом вопросе называй курорты побережья Анталии из directions (Кемер, Белек, Сиде, Аланья, Анталия), Стамбул не предлагай. Назвал курорт - direction с ним. Сам назвал другой курорт или город Турции (Бодрум, Мармарис, Стамбул) - ищи его, Анталию не навязывай.';

/**
 * The lines of the turn of the excursion tours (stage 10, part 97): the countries that have tours
 * switched on with dates after today, with their tours, and the tools; `open` — the customer has
 * not said the kind of the rest: ask it first (the owner: «Задавать все кто хочет в турцию»), in the
 * words of the country (stage 10, part 102: restKindQuestion), search_tours of such a country
 * answers rest_kind_unknown; the hotels of Antalya when Turkey has tours. None without tours.
 */
export function excursionLines(countries: readonly ExcursionCountry[], open: boolean): string[] {
  if (countries.length === 0) return [];
  const listed = countries
    .map((one) => `${one.country} - ${one.tours.map((tour) => `«${tour}»`).join(', ')}`)
    .join('; ');
  const questions = countries
    .map((one) => `${shortDashes(one.country)} - «${restKindQuestion(one.country)}»`)
    .join('; ');
  return [
    `- Экскурсионные туры турфирмы (группой по городам, с гидом, по программе) есть: ${shortDashes(listed)}. Ищи их только search_excursion_tours, программу и подробности тура - get_excursion_tour, заявку - create_excursion_lead.`,
    ...(open
      ? [
          `- Клиент хочет в одну из этих стран и сам не сказал, какой отдых хочет, - первым делом, до подбора отелей, спроси одним вопросом, без цен: ${questions}. Сам назвал курорт или город этой страны (Кемер, Бодрум, Стамбул) - в вопросе вместо Анталии назови его. Названные даты, город и состав не переспрашивай; search_tours по этой стране до его ответа ничего не ищет (rest_kind_unknown). Ответ «экскурсионный», «групповой», «по городам», «первое», «1» - экскурсионный тур (search_excursion_tours); «отдых», «отель», «море», «Анталия», «второе», «2» - отдых в отеле (search_tours). Хочет в другую страну - этот вопрос не задавай.`,
        ]
      : []),
    ...(countries.some((one) => sameCountry(one.country, 'Турция')) ? [ANTALYA_HOTELS] : []),
  ];
}
