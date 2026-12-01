import { readOfferRaw } from './offer-details.js';
import { hotelKeyOf } from './search-results.js';

/*
 * A charter or a scheduled flight of a tour (stage 10, part 31 — the agency, 2026-11-25: «Лучше
 * отправлять чартерные рейсы, а не регулярные»; the coordinator's reading of the names of the tours
 * of the server, the plan of the part, «Разбор названий туров»). Pure functions.
 */

export type FlightKind = 'charter' | 'regular';

/** A tour on a charter or a block of seats: «(BLOCK: SCAT)», «Soft Block», «а/к Air Astana Charter». */
export const CHARTER_TOUR = /\b(?:block|charter)\b/iu;
/** A tour on a scheduled flight: «(GDS: Flydubai)», «а/к Air Astana GDS +1», «Almaty Phuket Regular». */
export const REGULAR_TOUR = /\b(?:gds|regular)\b/iu;

/**
 * The kind of the flight of a tour: «block» or «charter» in its name — a charter; else «GDS» or
 * «Regular» — a scheduled flight; else the supplier's mark (`freightExternal` `Y`, the offer's
 * `regularFlight`) — a scheduled flight; else a charter. The name goes first: a «Soft Block» stays a
 * block, as the operator named it.
 */
export function flightKindOf(
  tour: string | undefined,
  regularFlight: boolean | undefined,
): FlightKind {
  const name = tour ?? '';
  if (CHARTER_TOUR.test(name)) return 'charter';
  if (REGULAR_TOUR.test(name)) return 'regular';
  return regularFlight === true ? 'regular' : 'charter';
}

/** Whether a stored offer (its `raw`) flies a scheduled flight. */
export function isRegularOffer(raw: unknown): boolean {
  const { tour, regularFlight } = readOfferRaw(raw);
  return flightKindOf(tour, regularFlight) === 'regular';
}

/**
 * The kind of the flight of a stored offer as the model and the customer's list are told it (stage
 * 10, part 47 — the dialogue of 01.12.2026: «а это чартерные рейсы?» was answered «в данных не
 * уточнено» of the tour «а/к Air Astana block»): flightKindOf of its tour and the supplier's mark;
 * null — a package without a flight (`packetType` 2), or a tour whose name says neither and no
 * mark of the supplier (SAMO marks every price: `freightExternal`) — nothing read, nothing told.
 * The order of a list still takes such a tour for a charter (isRegularOffer).
 */
export function offerFlightKind(raw: unknown): FlightKind | null {
  const { tour, regularFlight, packetType } = readOfferRaw(raw);
  if (packetType === 2) return null;
  const named = tour !== undefined && (CHARTER_TOUR.test(tour) || REGULAR_TOUR.test(tour));
  if (!named && regularFlight === undefined) return null;
  return flightKindOf(tour, regularFlight);
}

/** What dropRegularBesideCharter reads of an offer. */
interface FlightOffer {
  hotelKey?: string | null;
  supplierId: string;
  hotelExternalId: string;
  checkIn: string;
  raw: unknown;
}

/**
 * The offers without the scheduled flights of a hotel that has a charter (stage 10, part 31 — the
 * owner: a scheduled flight only when there is no charter): of a hotel (`hotelKey`; an offer
 * without one is its supplier's hotel) with an offer on a charter, its offers on a scheduled flight
 * go — over the whole window of the customer, or, `sameDate` (the dates of one hotel), on the date
 * of a charter only. A hotel of scheduled flights only keeps them. The order stays.
 */
export function dropRegularBesideCharter<T extends FlightOffer>(
  offers: readonly T[],
  sameDate = false,
): { kept: T[]; dropped: number } {
  const keyOf = (offer: T): string => {
    const hotel = offer.hotelKey ?? hotelKeyOf(offer.supplierId, offer.hotelExternalId);
    return sameDate ? `${hotel}|${offer.checkIn}` : hotel;
  };
  const regular = offers.map((offer) => isRegularOffer(offer.raw));
  const charters = new Set(offers.filter((_, at) => !regular[at]).map(keyOf));
  const kept = offers.filter((offer, at) => !regular[at] || !charters.has(keyOf(offer)));
  return { kept, dropped: offers.length - kept.length };
}
