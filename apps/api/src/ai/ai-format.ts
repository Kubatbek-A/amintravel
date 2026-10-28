import type { OfferAvailability, OfferSummary } from '@amin/contracts';
import { offerLabel } from './conversation-offers.js';

/*
 * How the AI's tools write what the model reads. Prices come written out, ready to be said: the
 * model never counts or converts a price (spec, section 7 «Правила»: the conversion to som is the
 * backend's).
 */

/** 1234567 → `1 234 567`. */
function groupDigits(whole: number): string {
  return String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** A price in its currency: `1 234 USD`, `1 234,50 USD` (cents only when there are). */
export function formatMoney(amount: number, currency: string): string {
  const cents = Math.round(amount * 100);
  const whole = Math.trunc(cents / 100);
  const rest = Math.abs(cents % 100);
  return `${groupDigits(whole)}${rest === 0 ? '' : `,${String(rest).padStart(2, '0')}`} ${currency}`;
}

/** The som price for reference, rounded to a som: `≈ 107 975 сом`; null without one. */
export function formatKgs(priceKgs: number | null): string | null {
  return priceKgs === null ? null : `≈ ${groupDigits(Math.round(priceKgs))} сом`;
}

/** An offer as the model sees it: its number in the conversation, never its id or supplier. */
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
  places: {
    hotel: OfferAvailability;
    flight_there: OfferAvailability;
    flight_back: OfferAvailability;
  };
  /** The link of the hotel for the customer (stage 6, part 5c): Booking.com, else the page at Kompas; null — none yet. */
  link: string | null;
  /** The link to this tour at Kompas with the search filled in; null when it cannot be built. */
  tour_link: string | null;
}

/** A supplier's text on one line, at most `max` characters: what the model reads of a supplier. */
export function plain(text: string, max = 100): string {
  const line = text.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  return line.length > max ? `${line.slice(0, max)}…` : line;
}

/** What of an offer the model reads, under its number `number`. */
export function offerView(offer: OfferSummary, number: number): OfferView {
  return {
    offer: offerLabel(number),
    hotel: plain(offer.hotel),
    stars: offer.stars,
    category: offer.category === null ? null : plain(offer.category, 40),
    resort: plain(offer.resort),
    room: plain(offer.room),
    meal: plain(offer.meal, 40),
    check_in: offer.checkIn,
    nights: offer.nights,
    adults: offer.adults,
    children_ages: offer.childrenAges,
    price: formatMoney(offer.price, offer.currency),
    price_kgs: formatKgs(offer.priceKgs),
    places: {
      hotel: offer.hotelAvailability,
      flight_there: offer.flightThere,
      flight_back: offer.flightBack,
    },
    link: offer.hotelLink,
    tour_link: offer.tourLink,
  };
}

/** One line of an offer for the turn's message: `T3 — Kompas Four 4*, Кемер, вылет …, 700 USD`. */
export function offerLine(offer: OfferSummary, number: number): string {
  const stars = offer.stars === null ? '' : ` ${offer.stars}*`;
  const kgs = formatKgs(offer.priceKgs);
  return `${offerLabel(number)} — ${plain(offer.hotel)}${stars}, ${plain(offer.resort)}, вылет ${offer.checkIn}, ${offer.nights} ноч., ${plain(offer.meal, 20)}, ${formatMoney(offer.price, offer.currency)}${kgs === null ? '' : ` (${kgs})`}`;
}
