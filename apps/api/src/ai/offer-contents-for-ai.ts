import type {
  FlightLeg,
  FlightPoint,
  OfferContentsResponse,
  PackageItem,
  PaidExtra,
} from '@amin/contracts';
import { formatKgs, formatMoney, plain, supplierCase } from './ai-format.js';
import { connectionMinutes, durationWords, flightMinutes } from './flight-duration.js';

/*
 * What the model reads of what an offer is made of (stage 9, part 5): the lines of the package in
 * words a customer understands (the flight, the kind of the transfer, the stay, the insurance by its
 * name, the excursions included, the tour code), each flight on a few short lines, and the paid
 * extras with their prices written out as the price of the tour is (ai-format.ts). The supplier's
 * own words stay where they are the name of a thing (an insurance, an excursion, an extra); the
 * names of the flights of the package never come here — a scheduled flight writes them with
 * stand-ins (`GDS TUDA -> GDS OBRATNO`), and the adapter drops its stand-in flights.
 */

/** Paid extras the model is given at most: the required ones first. */
export const PAID_EXTRAS_FOR_AI = 12;
/** Characters of a name of the supplier the model gets. */
const NAME_FOR_AI = 160;
/** The codes of a country before the words (`TH: `, `KZ: `). */
const COUNTRY_CODES = /^(?:[A-Z]{2}\s*:\s*)+/u;
/** The kind before the words of a service of the package (`Трансфер: `, `Экскурсии: `). */
const KIND_PREFIX = /^[^:]{2,40}:\s*/u;
/** What a line of the package the supplier stopped says. */
const STOPPED = ' — стоп-продажа, уточнит менеджер';

/** The name of a service of the package without its kind and the code of its country. */
const serviceName = (name: string): string =>
  plain(name.replace(KIND_PREFIX, '').replace(COUNTRY_CODES, ''), NAME_FOR_AI);

/** An insurance by its name, without the country before it («Таиланд, Thailand Халык - OCT»). */
function insuranceLine(name: string): string {
  const comma = name.indexOf(',');
  return `медицинская страховка: ${plain(comma > 0 ? name.slice(comma + 1) : name, NAME_FOR_AI)}`;
}

/** The mark of a stop, when one of `items` is stopped. */
const stopOf = (items: readonly PackageItem[]): string =>
  items.some((item) => item.stopped) ? STOPPED : '';

/**
 * The lines of the package in words, in the order a customer asks of them: the flight (there and
 * back when the package has both), the transfer (group, individual; to the hotel and back when the
 * package has both ways), the stay, then the insurances, the excursions and the other services in
 * the supplier's order, the tour code last.
 */
export function packageItemsForAi(items: readonly PackageItem[]): string[] {
  const of = (kind: PackageItem['kind']) => items.filter((item) => item.kind === kind);
  const lines: string[] = [];
  const flights = of('flight');
  if (flights.length > 0) {
    const economy = flights.some((item) => /econom|эконом/iu.test(item.name))
      ? ', эконом-класс'
      : '';
    const ways = flights.length > 1 ? 'авиаперелёт туда и обратно' : 'авиаперелёт';
    lines.push(`${ways}${economy}${stopOf(flights)}`);
  }
  const transfers = of('transfer');
  if (transfers.length > 0) {
    const kind = transfers.some((item) => /group/iu.test(item.name))
      ? 'групповой трансфер'
      : transfers.some((item) => /\bind/iu.test(item.name))
        ? 'индивидуальный трансфер'
        : 'трансфер';
    const both =
      transfers.length > 1 ||
      transfers.some((item) => item.dateFrom !== null && item.dateFrom !== item.dateTo);
    lines.push(`${kind}${both ? ' аэропорт - отель - аэропорт' : ''}${stopOf(transfers)}`);
  }
  const hotels = of('hotel');
  if (hotels.length > 0) lines.push(`проживание${stopOf(hotels)}`);
  for (const item of items) {
    if (item.kind === 'insurance') lines.push(`${insuranceLine(item.name)}${stopOf([item])}`);
    if (item.kind === 'excursion') {
      lines.push(`экскурсия (входит в тур): ${serviceName(item.name)}${stopOf([item])}`);
    }
    if (item.kind === 'service') {
      // Its kind before the words is all that says what it is («Виза: Египет»): kept.
      lines.push(`${plain(item.name.replace(COUNTRY_CODES, ''), NAME_FOR_AI)}${stopOf([item])}`);
    }
  }
  if (of('fee').length > 0) lines.push('туркод — гарантийный взнос туроператора');
  return lines;
}

/** What the tour includes, on one line, with its meal when the package has the hotel. */
export function includesOfItems(items: readonly PackageItem[], meal: string): string {
  const lines = packageItemsForAi(items);
  if (items.some((item) => item.kind === 'hotel')) {
    lines.push(`питание ${supplierCase(plain(meal, 40))}`);
  }
  return lines.join(', ');
}

/** A flight as the model reads it. */
export interface FlightForAi {
  date: string | null;
  /** Its number, as the supplier writes it. */
  flight: string;
  airline: string | null;
  /** The aircraft as the supplier names it («Airbus-320»; stage 10, part 51); null — not said. */
  aircraft: string | null;
  /** «02:00, Алматы, аэропорт ALA, терминал T2». */
  departs: string;
  /** «03:25 следующего дня, Бишкек, аэропорт Манас (FRU)». */
  arrives: string;
  /** In the air, by the zones of both airports («4 ч 40 мин»; part 51); null — not known. */
  duration: string | null;
  /** «багаж 23 кг, ручная кладь 5 кг»; null — not said. */
  baggage: string | null;
  /** Of a flight a way changes after (part 51): where, and how long it waits when known. */
  connection?: string;
}

/**
 * The supplier writes the airport of Bishkek `BSZ` (the code of its booking, not an IATA one); a
 * client knows it as Manas, FRU (review of part 51): the airport is named so, the monitor's flights
 * and the draft's alike.
 */
function manasOf(point: FlightPoint): FlightPoint {
  return point.code === 'BSZ'
    ? { ...point, code: 'FRU', airport: point.airport ?? 'Манас' }
    : point;
}

/** An end of a flight on one line: the time, the town, the airport with its code, the terminal. */
function pointLine(raw: FlightPoint, dayShift = 0): string {
  const point = manasOf(raw);
  const later = dayShift === 1 ? ' следующего дня' : dayShift > 1 ? ` (через ${dayShift} дн.)` : '';
  const name = point.airport === null ? null : plain(point.airport, 60);
  const airport =
    point.code === null
      ? name === null
        ? null
        : `аэропорт ${name}`
      : name === null
        ? `аэропорт ${point.code}`
        : `аэропорт ${name} (${point.code})`;
  return [
    point.time === null ? null : `${point.time}${later}`,
    point.town === null ? null : plain(point.town, 60),
    airport,
    point.terminal === null ? null : `терминал ${plain(point.terminal, 20)}`,
  ]
    .filter((part) => part !== null)
    .join(', ');
}

/** The baggage of a flight in words; null when nothing is said. */
function baggageLine(leg: FlightLeg): string | null {
  const parts = [
    leg.baggageKg === null ? null : `багаж ${leg.baggageKg} кг`,
    leg.handBaggageKg === null ? null : `ручная кладь ${leg.handBaggageKg} кг`,
  ].filter((part) => part !== null);
  return parts.length === 0 ? null : parts.join(', ');
}

/**
 * One flight for the model: its number (without the star of the supplier), airline, both ends,
 * the baggage. The seats of the flight are not given: the monitor of the flights tells the seats
 * of the block, and a scheduled flight of a price on sale has none there (GDS Almaty — Bangkok,
 * 2026-11-17); the seats a customer is told are those of the price (`flight_seats`, stage 10,
 * part 47).
 */
export function flightForAi(leg: FlightLeg): FlightForAi {
  const minutes = flightMinutes(leg);
  return {
    date: leg.date,
    flight: plain(leg.number.replace(/\*+$/u, ''), 20),
    airline: leg.airline === null ? null : supplierCase(plain(leg.airline, 60)),
    aircraft: leg.aircraft === null ? null : supplierCase(plain(leg.aircraft, 40)),
    departs: pointLine(leg.departure),
    arrives: pointLine(leg.arrival, leg.arrivalDayShift),
    duration: minutes === null ? null : durationWords(minutes),
    baggage: baggageLine(leg),
  };
}

/** Where a way changes flights and how long it waits: «пересадка: аэропорт DXB, ожидание 1 ч 45 мин». */
function connectionLine(landed: FlightLeg, next: FlightLeg): string {
  const where = pointLine({ ...landed.arrival, time: null });
  const other =
    next.departure.code !== null && manasOf(next.departure).code !== manasOf(landed.arrival).code
      ? `, вылет из аэропорта ${manasOf(next.departure).code}`
      : '';
  const wait = connectionMinutes(landed, next);
  return `пересадка: ${where}${other}${wait === null ? '' : `, ожидание ${durationWords(wait)}`}`;
}

/**
 * The flights of a way for the model, in the order they fly — one flight, a direct one; a flight a
 * way changes after has its `connection` (stage 10, part 51); null when the supplier gave none (the
 * manager confirms).
 */
export function flightsForAi(legs: readonly FlightLeg[] | null): FlightForAi[] | null {
  if (legs === null || legs.length === 0) return null;
  return legs.map((leg, index) => {
    const next = legs[index + 1];
    return next === undefined
      ? flightForAi(leg)
      : { ...flightForAi(leg), connection: connectionLine(leg, next) };
  });
}

/** The flights of a day a side may be (stage 9, part 5b): each on its own, no change between them. */
export function flightOptionsForAi(legs: readonly FlightLeg[] | null): FlightForAi[] | null {
  return legs === null || legs.length === 0 ? null : legs.map(flightForAi);
}

/** The flights of an offer as the contents and the draft give them. */
type Flights = Pick<OfferContentsResponse, 'there' | 'back' | 'thereOptions' | 'backOptions'>;

/** A side has a flight or flights of a day to choose from. */
const told = (legs: readonly FlightLeg[] | null, options: readonly FlightLeg[] | undefined) =>
  (legs !== null && legs.length > 0) || (options !== undefined && options.length > 0);

/** Both ways of an offer are told (stage 10, part 51): else its draft is asked for its flights. */
export function flightsTold(flights: Flights): boolean {
  return told(flights.there, flights.thereOptions) && told(flights.back, flights.backOptions);
}

/**
 * What the model is told of the flights of a scheduled flight read off the draft (stage 10, part
 * 51): of the schedule now, the manager confirms them; the booking tells no baggage of them.
 */
export function draftFlightNote(there: boolean, back: boolean): string {
  const which = there && back ? 'Рейсы туда и обратно' : there ? 'Рейс туда' : 'Рейс обратно';
  return `${which} — регулярного расписания на сейчас, по данным бронирования туроператора: назови номер и время, а окончательно рейс подтвердит менеджер; багаж такого рейса не указан — его уточнит менеджер.`;
}

/**
 * What the model is told of the flights a scheduled flight was priced with (stage 10, part 60):
 * named with the price; the fare of `flight_fare`; the manager books them.
 */
export const DRAFT_PRICED_FLIGHT_NOTE =
  'Рейсы, по которым туроператор посчитал цену price (регулярный рейс): называя цену, назови и эти рейсы — номер и время; багаж, тариф и возврат — по flight_fare (null — уточнит менеджер); рейс бронирует менеджер, он и подтвердит его окончательно.';

/**
 * The flights of an offer with those of its draft (stage 10, part 51): a way the monitor told
 * nothing of takes the draft's; `note` — draftFlightNote of the ways taken (`priced` — the flights
 * the price was asked with, part 60: DRAFT_PRICED_FLIGHT_NOTE), null — none was.
 */
export function withDraftFlights(
  own: Flights,
  draft: Flights | undefined,
  priced = false,
): { flights: Flights; note: string | null } {
  const takeThere =
    draft !== undefined &&
    !told(own.there, own.thereOptions) &&
    told(draft.there, draft.thereOptions);
  const takeBack =
    draft !== undefined && !told(own.back, own.backOptions) && told(draft.back, draft.backOptions);
  const there = draft !== undefined && takeThere ? draft : own;
  const back = draft !== undefined && takeBack ? draft : own;
  return {
    flights: {
      there: there.there,
      back: back.back,
      ...(there.thereOptions === undefined ? {} : { thereOptions: there.thereOptions }),
      ...(back.backOptions === undefined ? {} : { backOptions: back.backOptions }),
    },
    note:
      takeThere || takeBack
        ? priced
          ? DRAFT_PRICED_FLIGHT_NOTE
          : draftFlightNote(takeThere, takeBack)
        : null,
  };
}

/** The time of the flight there: of the flight when the supplier gave it, else of the tour. */
export function departureTimesForAi(
  there: readonly FlightLeg[] | null,
  listed: readonly string[] | undefined,
): string[] | null {
  const time = there?.[0]?.departure.time ?? null;
  if (time !== null) return [time];
  return listed === undefined || listed.length === 0 ? null : [...listed];
}

/**
 * The days in the hotel when they are not the days of the flights: of the price (`hotelCheckIn`,
 * `hotelCheckOut`), else of the line of the hotel in the package; null — the same, or not said.
 */
export function hotelDatesForAi(
  checkIn: string,
  raw: {
    checkOut?: string | undefined;
    hotelCheckIn?: string | undefined;
    hotelCheckOut?: string | undefined;
  },
  items: readonly PackageItem[] | null,
): { hotel_check_in: string | null; hotel_check_out: string | null } {
  // The line of the hotel of the package: only when it has one (a package of two hotels — the
  // first one's days are not the stay).
  const hotels = items?.filter((item) => item.kind === 'hotel') ?? [];
  const hotel = hotels.length === 1 ? hotels[0] : undefined;
  const hotelIn = raw.hotelCheckIn ?? hotel?.dateFrom ?? null;
  const hotelOut = raw.hotelCheckOut ?? hotel?.dateTo ?? null;
  return {
    hotel_check_in: hotelIn !== null && hotelIn !== checkIn ? hotelIn : null,
    hotel_check_out:
      hotelOut !== null && raw.checkOut !== undefined && hotelOut !== raw.checkOut
        ? hotelOut
        : null,
  };
}

/** A paid extra as the model reads it. */
export interface PaidExtraForAi {
  name: string;
  group: string;
  /** For the whole party, as the price of the tour is written: `421 USD`. */
  price: string;
  price_kgs: string | null;
  required: boolean;
}

/**
 * The paid extras for the model, the required ones first, PAID_EXTRAS_FOR_AI at most; null — none
 * said (the manager tells of them).
 */
export function paidExtrasForAi(extras: readonly PaidExtra[] | null): PaidExtraForAi[] | null {
  if (extras === null || extras.length === 0) return null;
  const ordered = [
    ...extras.filter((extra) => extra.required),
    ...extras.filter((extra) => !extra.required),
  ];
  return ordered.slice(0, PAID_EXTRAS_FOR_AI).map((extra) => ({
    name: plain(extra.name.replace(COUNTRY_CODES, ''), NAME_FOR_AI),
    group: plain(extra.group, 60),
    price: formatMoney(extra.price, extra.currency),
    price_kgs: formatKgs(extra.priceKgs),
    required: extra.required,
  }));
}
