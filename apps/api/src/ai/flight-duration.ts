import type { FlightLeg } from '@amin/contracts';
import { addDays } from '../search/search-plan.js';

/*
 * How long a flight is in the air (stage 10, part 51 — the owner of 01.12.2026: «нужно всегда
 * корректно отвечать по доп вопросам как еда в самолете, вес, время»). The times of a flight are
 * local, of the airport of each end (reference, section 14), so its length is told only when the
 * zone of both airports is known — AIRPORT_ZONES: the cities of the departures and the directions
 * of the agency and of the live answers; an airport not in it — no length, never a guess. The zone
 * is taken on the day of the flight: Egypt keeps a summer time.
 */

/** The zone (IANA) of an airport by its IATA code — and by BSZ, the code Kompas gives Manas. */
export const AIRPORT_ZONES: Readonly<Record<string, string>> = Object.freeze({
  // Kyrgyzstan, Kazakhstan (one zone, +5, since 2024), Uzbekistan.
  FRU: 'Asia/Bishkek',
  BSZ: 'Asia/Bishkek',
  OSS: 'Asia/Bishkek',
  ALA: 'Asia/Almaty',
  NQZ: 'Asia/Almaty',
  TSE: 'Asia/Almaty',
  CIT: 'Asia/Almaty',
  SCO: 'Asia/Aqtau',
  GUW: 'Asia/Atyrau',
  TAS: 'Asia/Tashkent',
  SKD: 'Asia/Samarkand',
  // The Emirates, Oman, Qatar, Saudi Arabia.
  DXB: 'Asia/Dubai',
  DWC: 'Asia/Dubai',
  SHJ: 'Asia/Dubai',
  AUH: 'Asia/Dubai',
  RKT: 'Asia/Dubai',
  MCT: 'Asia/Muscat',
  DOH: 'Asia/Qatar',
  JED: 'Asia/Riyadh',
  RUH: 'Asia/Riyadh',
  MED: 'Asia/Riyadh',
  // Turkey, Egypt.
  AYT: 'Europe/Istanbul',
  IST: 'Europe/Istanbul',
  SAW: 'Europe/Istanbul',
  DLM: 'Europe/Istanbul',
  BJV: 'Europe/Istanbul',
  ADB: 'Europe/Istanbul',
  GZP: 'Europe/Istanbul',
  SSH: 'Africa/Cairo',
  HRG: 'Africa/Cairo',
  CAI: 'Africa/Cairo',
  RMF: 'Africa/Cairo',
  // Thailand, Vietnam, China, Malaysia, Singapore, Indonesia.
  BKK: 'Asia/Bangkok',
  DMK: 'Asia/Bangkok',
  HKT: 'Asia/Bangkok',
  USM: 'Asia/Bangkok',
  UTP: 'Asia/Bangkok',
  KBV: 'Asia/Bangkok',
  CNX: 'Asia/Bangkok',
  PQC: 'Asia/Ho_Chi_Minh',
  CXR: 'Asia/Ho_Chi_Minh',
  DAD: 'Asia/Ho_Chi_Minh',
  SGN: 'Asia/Ho_Chi_Minh',
  HAN: 'Asia/Ho_Chi_Minh',
  SYX: 'Asia/Shanghai',
  HAK: 'Asia/Shanghai',
  PEK: 'Asia/Shanghai',
  PKX: 'Asia/Shanghai',
  PVG: 'Asia/Shanghai',
  KUL: 'Asia/Kuala_Lumpur',
  SIN: 'Asia/Singapore',
  DPS: 'Asia/Makassar',
  // The islands, India and Sri Lanka.
  MLE: 'Indian/Maldives',
  CMB: 'Asia/Colombo',
  SEZ: 'Indian/Mahe',
  MRU: 'Indian/Mauritius',
  ZNZ: 'Africa/Dar_es_Salaam',
  GOI: 'Asia/Kolkata',
  GOX: 'Asia/Kolkata',
  DEL: 'Asia/Kolkata',
  // The Caucasus, Russia, Montenegro, Cyprus.
  TBS: 'Asia/Tbilisi',
  BUS: 'Asia/Tbilisi',
  KUT: 'Asia/Tbilisi',
  GYD: 'Asia/Baku',
  EVN: 'Asia/Yerevan',
  SVO: 'Europe/Moscow',
  DME: 'Europe/Moscow',
  VKO: 'Europe/Moscow',
  TIV: 'Europe/Podgorica',
  TGD: 'Europe/Podgorica',
  LCA: 'Asia/Nicosia',
});

const MINUTE_MS = 60_000;
/** A length below this or above LONGEST_MINUTES is a date or a time given wrong: not told. */
const SHORTEST_MINUTES = 30;
const LONGEST_MINUTES = 20 * 60;
/** A wait of a change longer than this is no change of one trip. */
const LONGEST_WAIT_MINUTES = 48 * 60;

/** The offset of `zone` from UTC at `instant`, in minutes (`GMT+06:00` → 360). */
function offsetMinutes(zone: string, instant: number): number {
  const name =
    new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' })
      .formatToParts(instant)
      .find((part) => part.type === 'timeZoneName')?.value ?? 'GMT';
  const match = /GMT([+-])(\d{2}):(\d{2})/u.exec(name);
  if (match === null) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === '-' ? -minutes : minutes;
}

/** The moment `time` of `date` at `zone` is, in milliseconds. */
function instantOf(date: string, time: string, zone: string): number {
  const local = Date.parse(`${date}T${time}:00Z`);
  // The offset at the local time read as UTC, then at the moment it gives: right but within the
  // hour a clock changes.
  const first = local - offsetMinutes(zone, local) * MINUTE_MS;
  return local - offsetMinutes(zone, first) * MINUTE_MS;
}

/**
 * Minutes a flight is in the air; null — the zone of an airport, a date or a time not known, or a
 * length that cannot be (below 30 minutes or above 20 hours: a landing dated wrong).
 */
export function flightMinutes(
  leg: Pick<FlightLeg, 'date' | 'departure' | 'arrival' | 'arrivalDayShift'>,
): number | null {
  const from = leg.departure.code === null ? undefined : AIRPORT_ZONES[leg.departure.code];
  const to = leg.arrival.code === null ? undefined : AIRPORT_ZONES[leg.arrival.code];
  if (
    from === undefined ||
    to === undefined ||
    leg.date === null ||
    leg.departure.time === null ||
    leg.arrival.time === null
  ) {
    return null;
  }
  const departs = instantOf(leg.date, leg.departure.time, from);
  const lands = instantOf(addDays(leg.date, leg.arrivalDayShift), leg.arrival.time, to);
  const minutes = Math.round((lands - departs) / MINUTE_MS);
  return minutes >= SHORTEST_MINUTES && minutes <= LONGEST_MINUTES ? minutes : null;
}

/**
 * Minutes between a flight landing and the next one taking off at the airport of a change: both
 * times of one airport, no zone needed; null — two airports, a date or a time not said, or a wait
 * that cannot be.
 */
export function connectionMinutes(landed: FlightLeg, next: FlightLeg): number | null {
  if (
    landed.arrival.code === null ||
    landed.arrival.code !== next.departure.code ||
    landed.date === null ||
    next.date === null ||
    landed.arrival.time === null ||
    next.departure.time === null
  ) {
    return null;
  }
  const lands = Date.parse(
    `${addDays(landed.date, landed.arrivalDayShift)}T${landed.arrival.time}:00Z`,
  );
  const leaves = Date.parse(`${next.date}T${next.departure.time}:00Z`);
  const minutes = Math.round((leaves - lands) / MINUTE_MS);
  return minutes > 0 && minutes <= LONGEST_WAIT_MINUTES ? minutes : null;
}

/** «4 ч 40 мин», «7 ч», «45 мин». */
export function durationWords(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} мин`;
  return rest === 0 ? `${hours} ч` : `${hours} ч ${rest} мин`;
}
