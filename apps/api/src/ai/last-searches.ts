import { Injectable } from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { aiRuns, toolCalls } from '../db/schema.js';
import { addDays, normalizeName } from '../search/search-plan.js';

/*
 * What the customer asked of the search before this one (stage 10, part 93 — the owner, 2026-12-10,
 * of the dialogue Dubai → Abu Dhabi → Turkey → Hainan: «Фильтры старого запроса перенеслись на
 * новый. … такие моменты тоже надо чтобы бот логически думал к чему идет разговор»). The model
 * writes every search_tours anew from the dialogue, and wrote the airline, the meal and the stars of
 * the request of another direction into the new one. The code knows the request before (the last
 * search_tours of the conversation that searched — its input as `tool_calls` keeps it; in memory
 * for the tests, the dialogues of ai-eval and the test chat) and tells the model which conditions
 * of the new request are the old one's, the direction changed (carriedOver); the tool itself
 * searches again without them when nothing is found with them (search_tours, `relaxed`).
 */

/** The statuses of a search_tours that searched: its request is the one before the next. */
export const SEARCHED_STATUSES = ['found', 'nothing_found', 'choose', 'choose_direction'] as const;

/** A request of search_tours as the code compares it with the next one. */
export interface SearchAsk {
  country: string;
  resorts: readonly string[];
  direction: string | null;
  destination: string | null;
  checkInFrom: string;
  checkInTo: string;
  nightsFrom: number;
  nightsTo: number;
  airline: string | null;
  charterOnly: boolean;
  meals: readonly string[];
  stars: readonly number[];
  budgetMax: number | null;
  budgetCurrency: string | null;
  /** Nothing was found with it (`nothing_found`). */
  empty: boolean;
}

/** Where the request before is read: `tool_calls` of the conversation; memory — the tests. */
export interface LastSearchesStore {
  of(conversationId: string): Promise<SearchAsk | null>;
  keep(conversationId: string, ask: SearchAsk): Promise<void>;
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
const texts = (value: unknown): string[] =>
  Array.isArray(value) ? value.flatMap((one) => (text(one) === null ? [] : [text(one)!])) : [];
const whole = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/**
 * The request of an input of search_tours as written (the parsed one of the tool, or the one
 * `tool_calls.input` keeps); null — not one (no country or no dates). A return date gives the
 * nights of the trip.
 */
export function askOf(input: Record<string, unknown>, empty = false): SearchAsk | null {
  const country = text(input['country']);
  const from = text(input['check_in_from']);
  const to = text(input['check_in_to']);
  if (country === null || from === null || to === null) return null;
  const back = text(input['return_date']);
  const tripNights =
    back === null ? null : Math.round((Date.parse(back) - Date.parse(from)) / 86_400_000);
  const nightsFrom = tripNights ?? whole(input['nights_from']) ?? 0;
  const nightsTo = tripNights ?? whole(input['nights_to']) ?? nightsFrom;
  return {
    country,
    resorts: texts(input['resorts']),
    direction: text(input['direction']),
    destination: text(input['destination']),
    checkInFrom: from,
    checkInTo: back === null ? to : from,
    nightsFrom,
    nightsTo,
    airline: text(input['airline']),
    charterOnly: input['charter_only'] === true,
    meals: texts(input['meals']).map((one) => one.toUpperCase()),
    stars: Array.isArray(input['stars'])
      ? input['stars'].filter((one): one is number => typeof one === 'number')
      : [],
    budgetMax: whole(input['budget_max']),
    budgetCurrency: text(input['budget_currency']),
    empty,
  };
}

const same = (one: string | null, other: string | null): boolean =>
  one !== null && other !== null && normalizeName(one) === normalizeName(other);
const sameSet = (one: readonly string[], other: readonly string[]): boolean =>
  one.length === other.length &&
  [...one].map(normalizeName).sort().join('|') === [...other].map(normalizeName).sort().join('|');

/**
 * The customer changed the place: another country, or another resort, direction or destination
 * named on both sides (naming a resort of the same country after none is no change).
 */
export function placeChanged(before: SearchAsk, now: SearchAsk): boolean {
  if (normalizeName(before.country) !== normalizeName(now.country)) return true;
  if (before.resorts.length > 0 && now.resorts.length > 0 && !sameSet(before.resorts, now.resorts))
    return true;
  const named = (one: SearchAsk) => one.direction ?? one.destination;
  const was = named(before);
  const is = named(now);
  return was !== null && is !== null && !same(was, is);
}

/** A condition of a request that may come from the request of another place. */
export type CarriedFilter = 'airline' | 'charter_only' | 'meals' | 'stars' | 'budget' | 'nights';

/** The narrow ones: of the flight and the hotel — searched again without them when nothing found. */
export const NARROW_FILTERS: readonly CarriedFilter[] = [
  'airline',
  'charter_only',
  'meals',
  'stars',
];

/**
 * The conditions of `now` that are those of `before`, the place changed (placeChanged): the same
 * airline, charter, meals, stars, budget or nights; none — the same place, or nothing the same.
 */
export function carriedOver(before: SearchAsk | null, now: SearchAsk): CarriedFilter[] {
  if (before === null || !placeChanged(before, now)) return [];
  const carried: CarriedFilter[] = [];
  if (same(before.airline, now.airline)) carried.push('airline');
  if (before.charterOnly && now.charterOnly) carried.push('charter_only');
  if (now.meals.length > 0 && sameSet(before.meals, now.meals)) carried.push('meals');
  if (now.stars.length > 0 && sameSet(before.stars.map(String), now.stars.map(String)))
    carried.push('stars');
  if (
    now.budgetMax !== null &&
    before.budgetMax === now.budgetMax &&
    before.budgetCurrency === now.budgetCurrency
  ) {
    carried.push('budget');
  }
  if (before.nightsFrom === now.nightsFrom && before.nightsTo === now.nightsTo) {
    carried.push('nights');
  }
  return carried;
}

/** The dates and the nights the customer asked for, the code compares the offers with them. */
export interface AskedTrip {
  from: string;
  to: string;
  nightsFrom: number;
  nightsTo: number;
}

/**
 * What the customer asked of the trip for this search: its own window and nights — or, the search
 * before of the same place having found nothing on other dates or nights, those (stage 10, part
 * 93: «просили неделю», nothing on 7 nights, the search of 6 — the offers differ from the ask).
 */
export function askedTripOf(before: SearchAsk | null, now: SearchAsk): AskedTrip {
  const own = {
    from: now.checkInFrom,
    to: now.checkInTo,
    nightsFrom: now.nightsFrom,
    nightsTo: now.nightsTo,
  };
  if (before === null || !before.empty || placeChanged(before, now)) return own;
  const changed =
    before.checkInFrom !== now.checkInFrom ||
    before.checkInTo !== now.checkInTo ||
    before.nightsFrom !== now.nightsFrom ||
    before.nightsTo !== now.nightsTo;
  return changed
    ? {
        from: before.checkInFrom,
        to: before.checkInTo,
        nightsFrom: before.nightsFrom,
        nightsTo: before.nightsTo,
      }
    : own;
}

/** `2026-12-29` → `29.12`. */
export const dayMonth = (iso: string): string => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;

const nightsSaid = (from: number, to: number): string =>
  from === to ? `${from}` : `${from}–${to}`;

/**
 * How an offer differs from what the customer asked (stage 10, part 93 — «просили неделю, найдено 6
 * ночей»): the nights out of the nights asked, the departure out of the window asked, in words for
 * the model; none — it does not.
 */
export function differsOf(offer: { checkIn: string; nights: number }, asked: AskedTrip): string[] {
  const words: string[] = [];
  if (offer.nights < asked.nightsFrom || offer.nights > asked.nightsTo) {
    words.push(
      `${offer.nights} ноч., а просили ${nightsSaid(asked.nightsFrom, asked.nightsTo)} ноч.`,
    );
  }
  if (offer.checkIn < asked.from || offer.checkIn > asked.to) {
    words.push(
      `вылет ${dayMonth(offer.checkIn)}, а просили ${asked.from === asked.to ? dayMonth(asked.from) : `${dayMonth(asked.from)}–${dayMonth(asked.to)}`}`,
    );
  }
  return words;
}

/** A date of a departure out of the window asked (stage 10, part 93: «даты не того месяца»). */
export const outOfWindow = (date: string, asked: AskedTrip): boolean =>
  date < asked.from || date > asked.to;

/** The day after a trip of `nights` from `checkIn`. */
export const returnOf = (checkIn: string, nights: number): string => addDays(checkIn, nights);

/** The lists of dates of an answer of a search (objects with `check_in`) marked out of the window. */
const DATE_LISTS = ['nearest_dates', 'cheapest_dates', 'flight_dates', 'other_lengths'] as const;

/** What the model is told of offers that differ from the ask (stage 10, part 93). */
export const DIFFERS_MESSAGE =
  'У вариантов с differs условия расходятся с тем, что просил клиент (asked): в ответе прямо назови это расхождение словами клиенту («нашлось на 6 ночей, а не на 7», «вылет 03.01 - это уже январь»), не выдавай такие варианты за то, что он просил.';
/** What the model is told of the dates out of the window asked (stage 10, part 93). */
export const OTHER_PERIOD_MESSAGE =
  'Даты с other_period: true - вне дат, которые просил клиент (asked): называя их, прямо скажи, что это другой период (другой месяц или другие числа); в нужные даты вариантов нет - скажи это первым.';

/**
 * The answer of a search marked by the ask of the customer (stage 10, part 93): each offer that
 * differs from it — `differs` (differsOf); each date of the lists of dates out of its window —
 * `other_period: true`; any of them — `asked` (the dates and the nights asked) and what to say.
 */
export function markAsked(
  output: Record<string, unknown>,
  asked: AskedTrip,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...output };
  const messages: string[] = [];
  const offers = out['offers'];
  if (Array.isArray(offers)) {
    let differ = false;
    out['offers'] = offers.map((offer: unknown) => {
      if (offer === null || typeof offer !== 'object') return offer;
      const row = offer as Record<string, unknown>;
      if (typeof row['check_in'] !== 'string' || typeof row['nights'] !== 'number') return row;
      const differs = differsOf({ checkIn: row['check_in'], nights: row['nights'] }, asked);
      if (differs.length === 0) return row;
      differ = true;
      return { ...row, differs };
    });
    if (differ) messages.push(DIFFERS_MESSAGE);
  }
  let other = false;
  for (const key of DATE_LISTS) {
    const list = out[key];
    if (!Array.isArray(list)) continue;
    out[key] = list.map((one: unknown) => {
      if (one === null || typeof one !== 'object') return one;
      const row = one as Record<string, unknown>;
      if (typeof row['check_in'] !== 'string' || !outOfWindow(row['check_in'], asked)) return row;
      other = true;
      return { ...row, other_period: true };
    });
  }
  if (other) messages.push(OTHER_PERIOD_MESSAGE);
  if (messages.length === 0) return output;
  return {
    ...out,
    asked: {
      dates:
        asked.from === asked.to
          ? dayMonth(asked.from)
          : `${dayMonth(asked.from)}–${dayMonth(asked.to)}`,
      nights: nightsSaid(asked.nightsFrom, asked.nightsTo),
    },
    asked_message: messages.join(' '),
  };
}

/** The words of a condition carried over, for the model. */
const CARRIED_WORDS: Readonly<Record<CarriedFilter, string>> = {
  airline: 'авиакомпания',
  charter_only: 'только чартер',
  meals: 'питание',
  stars: 'звёзды',
  budget: 'бюджет',
  nights: 'ночи',
};

/** What the model is told of the conditions of another place in the new request (stage 10, part 93). */
export function carriedMessage(carried: readonly CarriedFilter[]): string {
  const narrow = carried.filter((one) => NARROW_FILTERS.includes(one));
  const told = carried.filter((one) => !NARROW_FILTERS.includes(one));
  const parts: string[] = [
    'carried_over - условия, которые совпадают с прошлым запросом о другом направлении.',
  ];
  if (narrow.length > 0) {
    parts.push(
      `${narrow.map((one) => CARRIED_WORDS[one]).join(', ')}: если клиент не называл их для нового направления, это перенос старого фильтра - сразу повтори search_tours без них; назвал - первой строкой скажи, что ищешь с ними.`,
    );
  }
  if (told.length > 0) {
    parts.push(
      `${told.map((one) => CARRIED_WORDS[one]).join(', ')}: если клиент о них для нового направления не говорил, одной фразой скажи, что оставил прежние, и спроси, менять ли.`,
    );
  }
  return parts.join(' ');
}

/** A condition the search drops when nothing is found with it (search_tours, `relaxed`). */
export type RelaxedFilter = 'airline' | 'charter_only' | 'meals' | 'budget';

/** What the model is told of a search made again without some conditions (stage 10, part 93). */
export function relaxedMessage(relaxed: readonly RelaxedFilter[]): string {
  const parts: string[] = [];
  const flight = relaxed.filter((one) => one !== 'budget');
  if (flight.length > 0) {
    parts.push(
      `С условиями прошлого запроса (${flight.map((one) => CARRIED_WORDS[one]).join(', ')}) ничего не нашлось - показано без них. Первой строкой скажи клиенту, что с этим условием вариантов нет и что показываешь без него.`,
    );
  }
  if (relaxed.includes('budget')) {
    parts.push(
      'В бюджет клиента ничего не вошло: показаны самые дешёвые варианты, они дороже бюджета. Первой строкой прямо скажи, что в бюджет ничего не нашлось, и назови самую низкую цену из списка; не называй их подходящими по бюджету.',
    );
  }
  return parts.join(' ');
}

/** The requests kept at most in memory: the oldest conversation is forgotten first. */
const MEMORY_MAX = 500;

/** The requests in memory: the tests, the eval world, the test chat. */
export function memoryLastSearches(): LastSearchesStore {
  const asks = new Map<string, SearchAsk>();
  return {
    of: (conversationId) => Promise.resolve(asks.get(conversationId) ?? null),
    keep: (conversationId, ask) => {
      asks.delete(conversationId);
      asks.set(conversationId, ask);
      const oldest = asks.keys().next();
      if (asks.size > MEMORY_MAX && oldest.done !== true) asks.delete(oldest.value);
      return Promise.resolve();
    },
  };
}

/**
 * The request before of a customer's conversation: the input of its last search_tours that
 * searched (SEARCHED_STATUSES), as `tool_calls` keeps it — kept by the run log of the turn, nothing
 * of its own to write (`keep` does nothing).
 */
@Injectable()
export class LastSearches implements LastSearchesStore {
  constructor(@InjectDb() private readonly db: Db) {}

  async of(conversationId: string): Promise<SearchAsk | null> {
    const [row] = await this.db
      .select({
        input: toolCalls.input,
        status: sql<string | null>`${toolCalls.output}->>'status'`,
      })
      .from(toolCalls)
      .innerJoin(aiRuns, eq(aiRuns.id, toolCalls.aiRunId))
      .where(
        and(
          eq(aiRuns.conversationId, conversationId),
          eq(toolCalls.name, 'search_tours'),
          eq(toolCalls.status, 'ok'),
          sql`${toolCalls.output}->>'status' in ${sql.raw(`(${SEARCHED_STATUSES.map((one) => `'${one}'`).join(', ')})`)}`,
        ),
      )
      .orderBy(desc(toolCalls.createdAt))
      .limit(1);
    return row === undefined ? null : askOf(row.input, row.status === 'nothing_found');
  }

  keep(): Promise<void> {
    return Promise.resolve();
  }
}
