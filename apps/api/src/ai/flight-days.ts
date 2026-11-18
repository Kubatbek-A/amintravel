import { type FlightLeg, type OfferContentsResponse, SETTINGS } from '@amin/contracts';
import { addDays } from '../search/search-plan.js';

/*
 * The days of rest the times of the flights take (stage 10, part 6; the agency's correction 2 of
 * 2026-11-18: «из Бишкека туристы прилетают на Хайнань в 23:55 первого дня, а обратный вылет
 * происходит в 08:00 утра последнего дня — теряются первый и последний дни отдыха»). The times of
 * the monitor of the flights are local, of the airport of each end (the live answers of
 * 2026-11-17: Bishkek 02:15 → Phu Quoc 12:00 and back 13:00 → 21:05 take 8 h 45 min and 9 h 05
 * min only so; the reference, section 14): the landing there and the take-off back are both at the
 * place of the rest, so the days between them are counted without a time zone. A day is lost only
 * when every flight the offer may take (the flight, or the flights of its day to choose from)
 * loses it; a side without a flight told (a scheduled flight) tells nothing. The code counts, the
 * model says the words of `lostDaysForAi`.
 */

/** A landing there at this time or later: the day it lands on is no day of rest. */
export const LATE_ARRIVAL_FROM = SETTINGS['search.lateArrivalFrom'].default.time;
/** A take-off back before this time: the day it takes off on is no day of rest. */
export const EARLY_DEPARTURE_BEFORE = SETTINGS['search.earlyDepartureUntil'].default.time;

/**
 * The times that lose a day (stage 10, part 11: `search.lateArrivalFrom`,
 * `search.earlyDepartureUntil`), `HH:MM`.
 */
export interface FlightLimits {
  lateFrom: string;
  earlyUntil: string;
}
/** The times of the defaults of the settings. */
export const DEFAULT_FLIGHT_LIMITS: FlightLimits = Object.freeze({
  lateFrom: LATE_ARRIVAL_FROM,
  earlyUntil: EARLY_DEPARTURE_BEFORE,
});

/** The flights of an offer, as OfferContents gives them. */
export type OfferFlightsOf = Pick<
  OfferContentsResponse,
  'there' | 'back' | 'thereOptions' | 'backOptions'
>;

/** What the times of the flights of an offer take of its days. */
export interface FlightDays {
  /** Every flight there it may take lands at LATE_ARRIVAL_FROM or later, or on a later day. */
  firstLost: boolean;
  /** Every one of them lands on a later day before LATE_ARRIVAL_FROM: the day it departs is spent on the way, no day at the place is lost. */
  firstOnTheWay: boolean;
  /** Every flight back it may take departs before EARLY_DEPARTURE_BEFORE. */
  lastLost: boolean;
  /** The times of the landing there (`23:55`, `08:30 следующего дня`) when the first is lost. */
  arrivals: string[];
  /** The times of the take-off back when the last is lost. */
  departures: string[];
  /**
   * The days of rest at the place — the first day not lost to the last one, both in — and the days
   * of the trip, the day of the flight there to the day of the flight back; null — the flights it
   * may take do not give one number, or a date is not said.
   */
  restDays: number | null;
  tripDays: number | null;
}

/** A flight there as counted: the day the trip starts, the day and the time it lands. */
interface Landing {
  start: string;
  date: string | null;
  time: string | null;
  /** Days after the start it lands on. */
  dayShift: number;
}

/** A flight back as counted: the day and the time it takes off. */
interface TakeOff {
  date: string | null;
  time: string | null;
}

/** Days from one date `YYYY-MM-DD` to another. */
const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** The flights there the offer may take: its flight (its last leg lands), else those of its day. */
function landingsOf(flights: OfferFlightsOf, checkIn: string): Landing[] {
  const routes: (readonly FlightLeg[])[] =
    flights.there !== null && flights.there.length > 0
      ? [flights.there]
      : (flights.thereOptions ?? []).map((one) => [one]);
  return routes.map((route) => {
    const first = route[0]!;
    const last = route[route.length - 1]!;
    const start = first.date ?? checkIn;
    // A leg without its date: the start's, only when it is the one leg.
    const flown = last.date ?? (route.length === 1 ? start : null);
    const date = flown === null ? null : addDays(flown, last.arrivalDayShift);
    return {
      start,
      date,
      time: last.arrival.time,
      dayShift: date === null ? last.arrivalDayShift : daysBetween(start, date),
    };
  });
}

/** The flights back the offer may take: its flight (its first leg departs), else those of its day. */
function takeOffsOf(flights: OfferFlightsOf, checkOut: string | null): TakeOff[] {
  const legs =
    flights.back !== null && flights.back.length > 0
      ? [flights.back[0]!]
      : (flights.backOptions ?? []);
  return legs.map((one) => ({ date: one.date ?? checkOut, time: one.departure.time }));
}

const landsLate = (landing: Landing, limits: FlightLimits): boolean =>
  landing.time !== null && (landing.dayShift > 0 || landing.time >= limits.lateFrom);

const leavesEarly = (takeOff: TakeOff, limits: FlightLimits): boolean =>
  takeOff.time !== null && takeOff.time < limits.earlyUntil;

/** A time of a landing in words: `23:55`, `08:30 следующего дня`. */
function landingWords(landing: Landing): string {
  const later =
    landing.dayShift === 1
      ? ' следующего дня'
      : landing.dayShift > 1
        ? ` (через ${landing.dayShift} дн.)`
        : '';
  return `${landing.time ?? ''}${later}`;
}

/** The days of rest and of the trip of one flight there and one back; null — a date or a time not said. */
function daysOf(
  landing: Landing,
  takeOff: TakeOff,
  limits: FlightLimits,
): { rest: number; trip: number } | null {
  if (
    landing.date === null ||
    landing.time === null ||
    takeOff.date === null ||
    takeOff.time === null
  ) {
    return null;
  }
  const first = landing.time >= limits.lateFrom ? addDays(landing.date, 1) : landing.date;
  const last = leavesEarly(takeOff, limits) ? addDays(takeOff.date, -1) : takeOff.date;
  return { rest: daysBetween(first, last) + 1, trip: daysBetween(landing.start, takeOff.date) + 1 };
}

/**
 * What the times of the flights take of the days of the trip `checkIn` — `checkOut` (the dates of
 * the offer: of a flight without its own date); null — no day lost, or not known.
 */
export function flightDaysOf(
  flights: OfferFlightsOf,
  trip: { checkIn: string; checkOut: string | null },
  limits: FlightLimits = DEFAULT_FLIGHT_LIMITS,
): FlightDays | null {
  const landings = landingsOf(flights, trip.checkIn);
  const takeOffs = takeOffsOf(flights, trip.checkOut);
  const firstLost = landings.length > 0 && landings.every((one) => landsLate(one, limits));
  const firstOnTheWay =
    firstLost && landings.every((one) => one.dayShift > 0 && (one.time ?? '') < limits.lateFrom);
  const lastLost = takeOffs.length > 0 && takeOffs.every((one) => leavesEarly(one, limits));
  if (!firstLost && !lastLost) return null;
  const counted = landings.flatMap((landing) =>
    takeOffs.map((takeOff) => daysOf(landing, takeOff, limits)),
  );
  const [first = null] = counted;
  const agreed =
    first !== null &&
    first.rest > 0 &&
    counted.every((one) => one !== null && one.rest === first.rest && one.trip === first.trip)
      ? first
      : null;
  return {
    firstLost,
    firstOnTheWay,
    lastLost,
    arrivals: firstLost ? [...new Set(landings.map(landingWords))] : [],
    departures: lastLost
      ? [...new Set(takeOffs.flatMap((one) => (one.time === null ? [] : [one.time])))]
      : [],
    restDays: agreed?.rest ?? null,
    tripDays: agreed?.trip ?? null,
  };
}

/** What the model is told of the days lost, in words: the times, the days, the days of rest left. */
export function lostDaysWords(days: FlightDays): string {
  const words: string[] = [];
  if (days.firstLost) {
    words.push(
      days.firstOnTheWay
        ? `Прилёт туда в ${days.arrivals.join(' или ')} — день вылета уходит на дорогу, отдых на месте — с дня прилёта.`
        : `Прилёт туда в ${days.arrivals.join(' или ')} — первый день отдыха теряется.`,
    );
  }
  if (days.lastLost) {
    const which =
      days.firstLost && !days.firstOnTheWay ? 'последний тоже' : 'последний день отдыха теряется';
    words.push(`Вылет обратно в ${days.departures.join(' или ')} — ${which}.`);
  }
  if (days.restDays !== null && days.tripDays !== null) {
    words.push(`Дней отдыха на месте: ${days.restDays} из ${days.tripDays} дней поездки.`);
  }
  return words.join(' ');
}

/** The words of the days lost for the model (lostDaysWords); null — none lost, or not known. */
export function lostDaysForAi(
  flights: OfferFlightsOf,
  trip: { checkIn: string; checkOut: string | null },
  limits: FlightLimits = DEFAULT_FLIGHT_LIMITS,
): string | null {
  const days = flightDaysOf(flights, trip, limits);
  return days === null ? null : lostDaysWords(days);
}
