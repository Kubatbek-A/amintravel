import type { OfferSummary } from '@amin/contracts';
import { offerLabel } from './conversation-offers.js';

/*
 * How the AI's tools write what the model reads. Prices come written out, ready to be said: the
 * model never counts or converts a price (spec, section 7 «Правила»: the conversion to som is the
 * backend's). Since stage 6, part 5d, a price comes rounded to a whole unit of its currency (the
 * owner, 2026-10-28: «2 231,75 USD» is not for a customer; the exact sum stays in the offer and the
 * lead, and a manager confirms it) — and nothing of a supplier's wording reaches the customer: the
 * availability as a note in words, a room's name in sentence case.
 */

/** 1234567 → `1 234 567`. */
function groupDigits(whole: number): string {
  return String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** A price in its currency, rounded to a whole unit: `1 234 USD` (1 234,50 → `1 235 USD`). */
export function formatMoney(amount: number, currency: string): string {
  return `${groupDigits(Math.round(amount))} ${currency}`;
}

/** The som price for reference, rounded to a som: `≈ 107 975 сом`; null without one. */
export function formatKgs(priceKgs: number | null): string | null {
  return priceKgs === null ? null : `≈ ${groupDigits(Math.round(priceKgs))} сом`;
}

/**
 * What the model may tell of the places of an offer, in words (stage 6, part 5d): the supplier's
 * flags («наличие по запросу») are not for a customer. `few` of the hotel or a flight — few places;
 * `no` — none; `yes`, `request` and `unknown` — nothing to say (a manager checks at the booking).
 */
export function availabilityNote(offer: OfferSummary): string | null {
  const flags = [offer.hotelAvailability, offer.flightThere, offer.flightBack];
  if (flags.includes('no')) return 'мест нет — этот вариант не предлагай';
  if (flags.includes('few')) return 'мест мало — если вариант нравится, стоит бронировать быстрее';
  return null;
}

/**
 * A room's name as the model reads it: the supplier's «TWIN ROOM NO VIEW» in sentence case («Twin
 * room no view»), on one line; a name with lower-case letters stays as it is. The model translates
 * it briefly for the customer (AI_RULES).
 */
export function roomForAi(room: string): string {
  const line = plain(room);
  return /\p{Lu}/u.test(line) && !/\p{Ll}/u.test(line)
    ? `${line.charAt(0)}${line.slice(1).toLowerCase()}`
    : line;
}

/** An offer as the model sees it: its place in its list, never its id or supplier. */
export interface OfferView {
  offer: string;
  hotel: string;
  stars: number | null;
  category: string | null;
  resort: string;
  room: string;
  meal: string;
  check_in: string;
  nights: number;
  adults: number;
  children_ages: number[];
  price: string;
  price_kgs: string | null;
  /** The places, in words (availabilityNote); null — nothing to say. */
  availability: string | null;
  /** The link of the hotel for the customer (stage 6, part 5c): Booking.com, else the page at Kompas; null — none yet. */
  link: string | null;
}

/** A supplier's text on one line, at most `max` characters: what the model reads of a supplier. */
export function plain(text: string, max = 100): string {
  const line = text.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  return line.length > max ? `${line.slice(0, max)}…` : line;
}

/** What of an offer the model reads, under its place `index` in its list (`№3`). */
export function offerView(offer: OfferSummary, index: number): OfferView {
  return {
    offer: offerLabel(index),
    hotel: plain(offer.hotel),
    stars: offer.stars,
    category: offer.category === null ? null : plain(offer.category, 40),
    resort: plain(offer.resort),
    room: roomForAi(offer.room),
    meal: plain(offer.meal, 40),
    check_in: offer.checkIn,
    nights: offer.nights,
    adults: offer.adults,
    children_ages: offer.childrenAges,
    price: formatMoney(offer.price, offer.currency),
    price_kgs: formatKgs(offer.priceKgs),
    availability: availabilityNote(offer),
    link: offer.hotelLink,
  };
}

/**
 * One line of an offer for the turn's message: `№3 — Kompas Four 4*, Кемер, вылет …, 7 ноч.,
 * Standard, AI, 700 USD`. With the room (stage 6, part 5e): in a list of the variants of one hotel
 * the rooms are what tells the numbers apart.
 */
export function offerLine(offer: OfferSummary, index: number): string {
  const stars = offer.stars === null ? '' : ` ${offer.stars}*`;
  const kgs = formatKgs(offer.priceKgs);
  return `${offerLabel(index)} — ${plain(offer.hotel)}${stars}, ${plain(offer.resort)}, вылет ${offer.checkIn}, ${offer.nights} ноч., ${plain(roomForAi(offer.room), 30)}, ${plain(offer.meal, 20)}, ${formatMoney(offer.price, offer.currency)}${kgs === null ? '' : ` (${kgs})`}`;
}
