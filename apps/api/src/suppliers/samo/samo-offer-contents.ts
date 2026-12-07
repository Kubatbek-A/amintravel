import type { OfferAvailability, PackageItemKind } from '@amin/contracts';
import * as z from 'zod';
import type {
  SupplierExtra,
  SupplierFlight,
  SupplierFlightPoint,
  SupplierOfferFlights,
  SupplierPackageItem,
} from '../travel-supplier.js';
import { samoDate, samoDecimal } from './samo-codecs.js';
import { SAMO_LINK_MAX_LENGTH, SAMO_MAX_PRICE } from './samo-prices.js';

/*
 * What the package of an offer is made of, its flights and its paid extras (stage 9, part 5): three
 * answers SAMO gives by the id of a price (`CATCLAIM`; reference, section 10), in the forms the live
 * answers of Kompas and Crystal Bay had on 2026-11-17 (`apps/api/test/fixtures/samo/details`).
 * `SearchTour_PACKET` and `SearchTour_ADDITIONAL_SERVICES` are not in the documentation of SAMO and
 * may change or go, so every reader here is lenient: an answer of another form, an empty one (`[]`,
 * `""`) or one without a readable row is "nothing said" (null), never a failure; a row it cannot
 * read is left out. Nothing is read beyond the fields of those answers.
 */

/** Rows of a list read at most: a package has 5–8 lines, the extras 2–6, a route 1–2 flights. */
export const CONTENTS_ROWS_MAX = 50;
/** The longest name or title of the supplier kept. */
export const CONTENTS_TEXT_MAX = 300;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A text of an answer on one line, cut to `max`; undefined when it is not a text or is empty. */
function textOf(value: unknown, max = CONTENTS_TEXT_MAX): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  return text === '' ? undefined : text.slice(0, max);
}

/** A date `YYYYMMDD` of an answer as ISO; undefined when it is not one. */
function dateOf(value: unknown): string | undefined {
  const parsed = samoDate.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/**
 * A page of the supplier: `https://` only, as the prices keep their links, and none in which
 * `reveals` sees our credentials (as the links of the description of a hotel are kept).
 */
function linkOf(value: unknown, reveals: (text: string) => boolean): string | undefined {
  const text = textOf(value, SAMO_LINK_MAX_LENGTH + 1);
  if (text === undefined || text.length > SAMO_LINK_MAX_LENGTH || !text.startsWith('https://')) {
    return undefined;
  }
  if (reveals(text) || /oauth_token/iu.test(text)) return undefined;
  return z.url({ protocol: /^https$/ }).safeParse(text).success ? text : undefined;
}

/** A flag of an answer (`1`, `"1"`, `true`); anything else is no. */
const flagOf = (value: unknown): boolean => value === true || value === 1 || value === '1';

/** The rows of a list, CONTENTS_ROWS_MAX at most; undefined when the value is not a list. */
const rowsOf = (value: unknown): unknown[] | undefined =>
  Array.isArray(value) ? value.slice(0, CONTENTS_ROWS_MAX) : undefined;

/** A list as said: an empty one says nothing. */
const said = <T>(items: T[]): T[] | null => (items.length === 0 ? null : items);

/** The words of a service of the package that tell what it is (`Трансфер: …`, `Экскурсии: …`). */
const SERVICE_KINDS: readonly (readonly [RegExp, PackageItemKind])[] = [
  [/^\s*(?:трансфер|transfer)/iu, 'transfer'],
  [/^\s*(?:экскурси|excursion)/iu, 'excursion'],
  [/туркод|tour\s*code/iu, 'fee'],
];

/** The kind of a line of `SearchTour_PACKET`: by its `type`; a service by its words. */
export function packageKindOf(type: unknown, name: string): PackageItemKind {
  switch (type) {
    case 'freight':
      return 'flight';
    case 'hotel':
      return 'hotel';
    case 'insure':
      return 'insurance';
    default:
      return SERVICE_KINDS.find(([words]) => words.test(name))?.[1] ?? 'service';
  }
}

/**
 * `SearchTour_PACKET`: the lines of the package in the supplier's order; null — nothing said. A
 * page in which `reveals` sees our credentials is left out.
 */
export function readPackage(
  value: unknown,
  reveals: (text: string) => boolean,
): SupplierPackageItem[] | null {
  const rows = rowsOf(value);
  if (rows === undefined) return null;
  const items: SupplierPackageItem[] = [];
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const name = textOf(row['name']) ?? textOf(row['nameAlt']);
    if (name === undefined) continue;
    const item: SupplierPackageItem = {
      kind: packageKindOf(row['type'], name),
      name,
      stopped: flagOf(row['stopsale']),
    };
    const from = dateOf(row['dateBeg']);
    const to = dateOf(row['dateEnd']);
    const url = linkOf(row['url'], reveals);
    if (from !== undefined) item.dateFrom = from;
    if (to !== undefined) item.dateTo = to;
    if (url !== undefined) item.url = url;
    items.push(item);
  }
  return said(items);
}

/** A town of a route: none for the stand-ins of a scheduled flight (`GDS TUDA`, `GDS OBRATNO`). */
function townOf(value: unknown): string | undefined {
  const town = textOf(value, 100);
  return town === undefined || /^GDS\b/iu.test(town) ? undefined : town;
}

/** `02:00`, `03:25+1`: the time `HH:MM` and the days after the departure; undefined — no time. */
export function flightTimeOf(value: unknown): { time: string; dayShift: number } | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^(\d{1,2}):(\d{2})(?:\s*\+\s*(\d))?$/u.exec(value.trim());
  if (match === null) return undefined;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return undefined;
  return { time: `${String(hours).padStart(2, '0')}:${match[2]}`, dayShift: Number(match[3] ?? 0) };
}

/** An airport code: three Latin capitals (`ALA`). */
const AIRPORT_CODE = /^[A-Z]{3}$/u;

/**
 * An end of a flight: the town of the route, the airport (`port`: a code at Kompas, a name at
 * Crystal Bay) and its code (`portAlias`), the terminal, the time; and the days after the departure.
 */
function pointOf(
  value: unknown,
  town: string | undefined,
): { point: SupplierFlightPoint; dayShift: number } {
  const point: SupplierFlightPoint = {};
  if (town !== undefined) point.town = town;
  if (!isRecord(value)) return { point, dayShift: 0 };
  const alias = textOf(value['portAlias'], 10);
  const port = textOf(value['port'], 100);
  const code = [alias, port].find((one) => one !== undefined && AIRPORT_CODE.test(one));
  if (code !== undefined) point.code = code;
  if (port !== undefined && port !== code) point.airport = port;
  const terminal = textOf(value['terminal'], 20);
  if (terminal !== undefined) point.terminal = terminal;
  const time = flightTimeOf(value['time']);
  if (time !== undefined) point.time = time.time;
  return { point, dayShift: time?.dayShift ?? 0 };
}

/**
 * The status of the seats of a class (`yesplace`, `noplace`, `requestplace` — on request: the live
 * answer of Crystal Bay for KC 563, stage 10, part 31) in the common model.
 */
function seatsOf(status: unknown): OfferAvailability {
  switch (status) {
    case 'yesplace':
      return 'yes';
    case 'noplace':
      return 'no';
    case 'requestplace':
      return 'request';
    default:
      return 'unknown';
  }
}

/** Kilograms of baggage, when said and more than none (0 and `""` are not said). */
function kilogramsOf(value: unknown): number | undefined {
  const parsed = samoDecimal.safeParse(value);
  return parsed.success && parsed.data > 0 && parsed.data <= 100 ? parsed.data : undefined;
}

/** What a flight of a route knows of the route: its day and the towns at its ends. */
interface RouteSide {
  date?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
}

/**
 * One flight: its number, airline and aircraft, both ends, the seats and the baggage of the economy
 * class (the class of the price). Undefined for a stand-in — a scheduled (GDS) flight the supplier
 * names «Регулярный» and gives no time of: its number and times only the booking tells.
 */
export function readFlight(value: unknown, route: RouteSide): SupplierFlight | undefined {
  if (!isRecord(value)) return undefined;
  const number = textOf(value['name'], 40)?.replace(/\.+$/u, '');
  const departure = pointOf(value['departure'], route.from);
  const arrival = pointOf(value['arrival'], route.to);
  if (
    number === undefined ||
    number === '' ||
    /^регулярн/iu.test(number) ||
    departure.point.time === undefined
  ) {
    return undefined;
  }
  const places = Array.isArray(value['places']) ? value['places'] : [];
  const econom: unknown = places.find((place) => isRecord(place) && place['class'] === 'econom');
  const flight: SupplierFlight = {
    number,
    departure: departure.point,
    arrival: arrival.point,
    arrivalDayShift: arrival.dayShift,
    seats: isRecord(econom) ? seatsOf(econom['status']) : 'unknown',
  };
  const date = dateOf(value['date']) ?? route.date;
  if (date !== undefined) flight.date = date;
  const airline = textOf(value['transportCompany'], 100);
  if (airline !== undefined) flight.airline = airline;
  const aircraft = textOf(value['transportType'], 100);
  if (aircraft !== undefined) flight.aircraft = aircraft;
  const baggage: Record<string, unknown> =
    isRecord(econom) && isRecord(econom['baggage']) ? econom['baggage'] : {};
  const kilograms = kilogramsOf(baggage['baggage']);
  if (kilograms !== undefined) flight.baggageKg = kilograms;
  const hand = kilogramsOf(baggage['baggageHand']);
  if (hand !== undefined) flight.handBaggageKg = hand;
  return flight;
}

/** What a route tells: its flight, or the flights of the day it may be (stage 9, part 5b). */
interface RouteFlights {
  flight?: SupplierFlight;
  options?: SupplierFlight[];
}

/** The airport of an end of a flight, to tell one way from another: its code, else its name. */
const portOf = (point: SupplierFlightPoint): string | undefined => point.code ?? point.airport;

/**
 * The flights of a route. One flight is the flight. Several flights between the same airports are
 * flights of the day to choose from (the live answers of 2026-11-17: `SM882` 10:15 and `VSV 5291`
 * 10:50, Almaty — Sharm el-Sheikh): when `times` (the `listTime` of the price) lists one time and
 * one flight flies at it, that flight is the flight; else (none, several, or more times listed than
 * flights matched) the flights `times` lists, when several, else all of them, are options, and which
 * one the booking takes the manager confirms. A route with a flight not told
 * (a stand-in of a scheduled flight) or with flights between other airports (a connection) tells
 * nothing. The same flight twice is one flight.
 */
function routeFlights(route: unknown, times: readonly string[]): RouteFlights {
  if (!isRecord(route)) return {};
  const info: Record<string, unknown> = isRecord(route['info']) ? route['info'] : {};
  const side: RouteSide = {
    date: dateOf(info['date']),
    from: townOf(info['sourceTown']),
    to: townOf(info['targetTown']),
  };
  const flights: SupplierFlight[] = [];
  for (const row of rowsOf(route['freights']) ?? []) {
    const flight = readFlight(row, side);
    if (flight === undefined) return {};
    const same = flights.some(
      (one) =>
        one.number === flight.number &&
        one.date === flight.date &&
        one.departure.time === flight.departure.time,
    );
    if (!same) flights.push(flight);
  }
  const [first] = flights;
  if (first === undefined) return {};
  if (flights.length === 1) return { flight: first };
  const from = portOf(first.departure);
  const to = portOf(first.arrival);
  if (
    from === undefined ||
    to === undefined ||
    flights.some((one) => portOf(one.departure) !== from || portOf(one.arrival) !== to)
  ) {
    return {};
  }
  const listed = flights.filter(
    (one) => one.departure.time !== undefined && times.includes(one.departure.time),
  );
  const [chosen] = listed;
  if (chosen !== undefined && listed.length === 1 && times.length === 1) return { flight: chosen };
  return { options: listed.length > 1 ? listed : flights };
}

/** The flights of a list, each with its own date (the form `{direct, back}`). */
function listFlights(value: unknown): SupplierFlight[] {
  const flights: SupplierFlight[] = [];
  for (const row of rowsOf(value) ?? []) {
    const flight = readFlight(row, {});
    if (flight !== undefined) flights.push(flight);
  }
  return flights;
}

/** The flights there and back of an offer, and the flights of the day a side may be. */
export interface OfferFlights {
  there: SupplierFlight[] | null;
  back: SupplierFlight[] | null;
  /** The flights of the day there or back may be, when its flight is not one (stage 9, part 5b). */
  thereOptions?: SupplierFlight[];
  backOptions?: SupplierFlight[];
}

/**
 * `FreightMonitor_FREIGHTSBYPACKET`: the flights there (the first route) and back (the second); a side
 * without a flight is null and has its options when it has flights of a day to choose from. The
 * flight there is the one at a time of `departureTimes` (the `listTime` of the price; it tells no
 * time of the way back). The form of `FreightMonitor_FREIGHTS` (`{direct, back}` — the answer to
 * the id of no tour has it) is read too.
 */
export function readFlights(value: unknown, departureTimes: readonly string[] = []): OfferFlights {
  if (!isRecord(value)) return { there: null, back: null };
  const routes = rowsOf(value['routes']);
  if (routes !== undefined) {
    // There and back, as every live answer had them; more routes (a flight inside a combined tour,
    // a connection given as routes of its own) are not told: which is the way back is a guess.
    if (routes.length === 0 || routes.length > 2) return { there: null, back: null };
    const there = routeFlights(routes[0], departureTimes);
    const back: RouteFlights = routes.length === 2 ? routeFlights(routes[1], []) : {};
    return {
      there: there.flight === undefined ? null : [there.flight],
      back: back.flight === undefined ? null : [back.flight],
      ...(there.options === undefined ? {} : { thereOptions: there.options }),
      ...(back.options === undefined ? {} : { backOptions: back.options }),
    };
  }
  return { there: said(listFlights(value['direct'])), back: said(listFlights(value['back'])) };
}

/** A time of the booking (`05:55`, `04:15:00`) as `HH:MM`; undefined — not one. */
function bookingTimeOf(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/u.exec(value.trim());
  if (match === null) return undefined;
  const hours = Number(match[1]);
  if (hours > 23 || Number(match[2]) > 59) return undefined;
  return `${String(hours).padStart(2, '0')}:${match[2]}`;
}

/** A date of the booking (`2026-12-14`, `2026-12-14T00:00:00`) as ISO; undefined — not one. */
function bookingDateOf(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const date = value.trim().slice(0, 10);
  return z.iso.date().safeParse(date).success ? date : undefined;
}

/**
 * An end of a flight of the booking (`src_…` or `trg_…`): the code of the airport, its name when it
 * is not the code, the town when it is neither (the booking writes `BSZ` for the town of a GDS
 * flight), the time.
 */
function bookingPointOf(
  row: Record<string, unknown>,
  end: 'src' | 'trg',
  time: string,
): SupplierFlightPoint {
  const point: SupplierFlightPoint = {};
  const alias = textOf(row[`${end}_port_alias`], 10);
  const port = textOf(row[`${end}_port_name`], 100);
  const code = [alias, port].find((one) => one !== undefined && AIRPORT_CODE.test(one));
  if (code !== undefined) point.code = code;
  if (port !== undefined && port !== code) point.airport = port;
  const town = townOf(row[`${end}_town_name`]);
  if (town !== undefined && town !== code && town !== port) point.town = town;
  point.time = time;
  return point;
}

/** Days from one ISO date to another. */
const daysFrom = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** A flight of `Booking_GetFreights` and its way: 0 — there, 1 — back. */
interface DraftFlight {
  way: 0 | 1;
  flight: SupplierFlight;
}

/** The way of a flight of the booking (`route_index`): 0 or 1, else undefined. */
function wayOf(value: unknown): 0 | 1 | undefined {
  const way = typeof value === 'string' && /^\d$/u.test(value.trim()) ? Number(value) : value;
  return way === 0 || way === 1 ? way : undefined;
}

/**
 * One flight of `Booking_GetFreights`: its number, day, both ends and times, the days after the
 * departure it lands (`dateend`; more than two — not believed: none); undefined — a way other than
 * there and back, or no number, day or time. The booking tells no airline, seats or baggage.
 */
function readDraftFlight(value: unknown): DraftFlight | undefined {
  if (!isRecord(value)) return undefined;
  const way = wayOf(value['route_index']);
  const number = textOf(value['name'], 40)?.replace(/\.+$/u, '');
  const date = bookingDateOf(value['datebeg']);
  const departs = bookingTimeOf(value['src_time']);
  const lands = bookingTimeOf(value['trg_time']);
  if (
    way === undefined ||
    number === undefined ||
    /^регулярн/iu.test(number) ||
    date === undefined ||
    departs === undefined ||
    lands === undefined
  ) {
    return undefined;
  }
  const landed = bookingDateOf(value['dateend']);
  const shift = landed === undefined ? 0 : daysFrom(date, landed);
  return {
    way,
    flight: {
      date,
      number,
      departure: bookingPointOf(value, 'src', departs),
      arrival: bookingPointOf(value, 'trg', lands),
      arrivalDayShift: shift >= 0 && shift <= 2 ? shift : 0,
      seats: 'unknown',
    },
  };
}

/** A way of the flights of a side as a key: the same flights of two offers are one way. */
const wayKey = (legs: readonly SupplierFlight[]): string =>
  JSON.stringify(
    legs.map((leg) => [
      leg.number,
      leg.date,
      leg.departure.time,
      leg.departure.code,
      leg.arrival.time,
      leg.arrival.code,
    ]),
  );

/**
 * The ways of a side of one offer (stage 10, part 60 — the probe of 07.12.2026, Pegasus: one offer
 * of PC 707 twice there and PC 708 22:15 and PC 706 00:10 back): the same flight twice is one; legs
 * that do not chain (where one lands is not where the next departs, both known) are ways of their
 * own — flights of a day to choose from, not a connection; else one way.
 */
function waysOfOffer(legs: readonly SupplierFlight[]): SupplierFlight[][] {
  const once = [...new Map(legs.map((leg) => [wayKey([leg]), leg])).values()];
  if (once.length === 0) return [];
  const apart = once.some((leg, index) => {
    const next = once[index + 1];
    return (
      next !== undefined &&
      leg.arrival.code !== undefined &&
      next.departure.code !== undefined &&
      leg.arrival.code !== next.departure.code
    );
  });
  return apart ? once.map((leg) => [leg]) : [once];
}

/** What the ways of a side tell: its flights, or the flights of a day to choose from. */
function sideOf(ways: readonly SupplierFlight[][]): {
  flights?: SupplierFlight[];
  options?: SupplierFlight[];
} {
  const [first] = ways;
  if (first === undefined) return {};
  if (ways.length === 1) return { flights: first };
  // Several ways of one flight each: the booking takes one of them; of a connection each — which
  // one is no flight to name.
  return ways.every((way) => way.length === 1) ? { options: ways.map((way) => way[0]!) } : {};
}

/**
 * `Booking_GetFreights` of the draft of a tour on a scheduled flight (stage 10, part 51; reference,
 * section 16): `{<offer>: [flight]}` — each offer the flights of a way there (`route_index` 0) or
 * back (1), or of both; several flights of a way are a connection, in the order they fly. The same
 * way in several offers (the probe of 01.12.2026: two offers of the same FZ 1690 and FZ 1689, of
 * fares the answer does not tell apart) is one. A side of one way — its flights; of several ways of
 * one flight each — its options; of several connections — nothing. An offer with a flight it cannot
 * read tells nothing. Null — nothing told of either side.
 */
export function readDraftFlights(value: unknown): SupplierOfferFlights | null {
  if (!isRecord(value)) return null;
  const ways = [new Map<string, SupplierFlight[]>(), new Map<string, SupplierFlight[]>()] as const;
  for (const offer of Object.values(value).slice(0, CONTENTS_ROWS_MAX)) {
    const rows = Array.isArray(offer) ? offer.slice(0, CONTENTS_ROWS_MAX) : [offer];
    const read = rows.map(readDraftFlight);
    const flights = read.filter((one): one is DraftFlight => one !== undefined);
    // Half a connection is no way.
    if (flights.length === 0 || flights.length < read.length) continue;
    for (const side of [0, 1] as const) {
      const legs = flights
        .filter((one) => one.way === side)
        .map((one) => one.flight)
        .sort((one, other) =>
          `${one.date ?? ''} ${one.departure.time ?? ''}`.localeCompare(
            `${other.date ?? ''} ${other.departure.time ?? ''}`,
          ),
        );
      for (const way of waysOfOffer(legs)) ways[side].set(wayKey(way), way);
    }
  }
  const there = sideOf([...ways[0].values()]);
  const back = sideOf([...ways[1].values()]);
  if (
    there.flights === undefined &&
    there.options === undefined &&
    back.flights === undefined &&
    back.options === undefined
  ) {
    return null;
  }
  return {
    there: there.flights ?? null,
    back: back.flights ?? null,
    ...(there.options === undefined ? {} : { thereOptions: there.options }),
    ...(back.options === undefined ? {} : { backOptions: back.options }),
  };
}

/** The id of an offer of the flights of a draft (`offer_guid`). */
const OFFER_GUID = /^[0-9A-Za-z-]{8,64}$/u;

/** One offer of the flights of a draft: its id and its flights. */
export interface DraftFreightOffer {
  guid: string;
  flights: SupplierOfferFlights;
}

/**
 * The offers of `Booking_GetFreights` one by one (stage 10, part 60): each `offer_guid` that can be
 * one with the flights it tells (readDraftFlights of it alone), in the order of the answer; an offer
 * that tells none is left out.
 */
export function readDraftOffers(value: unknown): DraftFreightOffer[] {
  if (!isRecord(value)) return [];
  return Object.entries(value)
    .slice(0, CONTENTS_ROWS_MAX)
    .flatMap(([guid, rows]) => {
      if (!OFFER_GUID.test(guid)) return [];
      const flights = readDraftFlights({ [guid]: rows });
      return flights === null ? [] : [{ guid, flights }];
    });
}

/**
 * What the price of a draft with a scheduled flight says of its fare (stage 10, part 60):
 * `baggage` — the words of the baggage («Включена перевозка 20 кг багажа на пассажира», «30 кг»),
 * `baggageKg` — its kilograms when one number, `tariff` — the name of the fare, `refund` — the words
 * of a refund (none when it says there is no information).
 */
export interface DraftFare {
  baggage: string | null;
  baggageKg: number | null;
  tariff: string | null;
  refund: string | null;
}

/** The kilograms of a line («30kg», «20 кг»), one number only. */
const KILOGRAMS = /(?<!\d)(\d{1,2})\s*(?:kg|кг)(?![a-zа-я])/giu;

/**
 * `external_freight_message` of `Booking_CalcClaim` after `Booking_SetFreight` (the probe of
 * 07.12.2026: «<b>Time-limit: 07.12.2026 23:59</b> … Рейсы: 14.12.2026 FZ 1690 (BSZ 05:55 - DXB
 * 08:55) 30kg …», of Pegasus and Air Astana «Таймлимит: … Возврат: … Багаж: … Тариф: Basic»): the
 * tags out, line by line; the time limit of the fare at the airline is never read (it is not the
 * customer's). The baggage of the «Багаж:» line, else of the lines of the flights when all say one
 * number. Every text short; nothing else of the message is kept.
 */
export function readFreightMessage(value: unknown): DraftFare {
  const text = typeof value === 'string' ? value : '';
  const lines = text
    .replace(/<[^>]*>/gu, '\n')
    .split(/\r?\n/u)
    .map((line) => line.replace(/\s+/gu, ' ').trim())
    .filter((line) => line !== '' && !/time-?limit|тайм-?лимит|сокращен/iu.test(line));
  const field = (name: RegExp): string | null => {
    const line = lines.find((one) => name.test(one));
    const said = line
      ?.replace(name, '')
      .replace(/[.\s]+$/u, '')
      .trim();
    return said === undefined || said === '' ? null : said.slice(0, 120);
  };
  const said = field(/^Багаж\s*:\s*/iu);
  const tariff = field(/^Тариф\s*:\s*/iu);
  const refund = field(/^Возврат\s*:\s*/iu);
  const kilograms = (line: string) => [...line.matchAll(KILOGRAMS)].map((one) => Number(one[1]));
  // The lines of the flights: «14.12.2026 FZ 1690 (BSZ 05:55 - DXB 08:55) 30kg».
  const ofFlights = lines
    .filter((line) => /^\d{2}\.\d{2}\.\d{4} .*\(.*\)/u.test(line))
    .map(kilograms);
  const flightKg = new Set(ofFlights.flat());
  const allSay = ofFlights.length > 0 && ofFlights.every((one) => one.length === 1);
  const fromFlights = allSay && flightKg.size === 1 ? [...flightKg][0]! : null;
  const fromLine = said === null ? [] : kilograms(said);
  const baggageKg = fromLine.length === 1 ? fromLine[0]! : said === null ? fromFlights : null;
  return {
    baggage: said ?? (fromFlights === null ? null : `${fromFlights} кг`),
    baggageKg: baggageKg !== null && baggageKg > 0 ? baggageKg : null,
    tariff: tariff === null ? null : tariff.slice(0, 60),
    refund: refund === null || /нет информации/iu.test(refund) ? null : refund,
  };
}

/**
 * One paid extra of a group; undefined without a name, a price above none or a currency: a free
 * one is not a paid extra.
 */
function readExtra(
  value: unknown,
  group: string,
  reveals: (text: string) => boolean,
): SupplierExtra | undefined {
  if (!isRecord(value)) return undefined;
  // A line of the package, in the price of the tour already (reference, section 15: `packet` 1).
  if (flagOf(value['Packet'])) return undefined;
  const name = textOf(value['name']) ?? textOf(value['nameAlt']);
  const price = samoDecimal.safeParse(value['price']);
  const currency = textOf(value['currency'], 10);
  if (
    name === undefined ||
    currency === undefined ||
    !price.success ||
    price.data <= 0 ||
    price.data > SAMO_MAX_PRICE
  ) {
    return undefined;
  }
  const extra: SupplierExtra = {
    group,
    name,
    title: textOf(value['title']) ?? name,
    price: price.data,
    currency,
    required: flagOf(value['Required']),
  };
  const from = dateOf(value['dateBeg']);
  const to = dateOf(value['dateEnd']);
  const url = linkOf(value['url'], reveals);
  if (from !== undefined) extra.dateFrom = from;
  if (to !== undefined) extra.dateTo = to;
  if (url !== undefined) extra.url = url;
  return extra;
}

/**
 * `SearchTour_ADDITIONAL_SERVICES`: the paid extras of every group (`[{id, name, services}]`), in
 * the supplier's order, CONTENTS_ROWS_MAX at most. Stage 10, part 41 (the task of 30.11, point 6:
 * «нет данных» and «доплат нет» were one): `[]` — the supplier said it has none (`[]` and `""`: so
 * the live answers give a tour without extras — and an id of no tour, which the code never sends);
 * null — an answer of another form, not read.
 */
export function readExtras(
  value: unknown,
  reveals: (text: string) => boolean,
): SupplierExtra[] | null {
  if (value === '') return [];
  const groups = rowsOf(value);
  if (groups === undefined) return null;
  const extras: SupplierExtra[] = [];
  for (const group of groups) {
    if (!isRecord(group)) continue;
    const name = textOf(group['name'], 100) ?? '';
    for (const service of rowsOf(group['services']) ?? []) {
      const extra = readExtra(service, name, reveals);
      if (extra !== undefined && extras.length < CONTENTS_ROWS_MAX) extras.push(extra);
    }
  }
  return extras;
}
